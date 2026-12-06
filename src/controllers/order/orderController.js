import { db } from '../../config/firebase.js';
import { v2 as cloudinary } from 'cloudinary';

cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

const MAX_IMAGE_BYTES = 7 * 1024 * 1024;
const MAX_ORDER_PHOTOS = 4;

const parseImageDataUrl = (dataUrl) => {
    if (typeof dataUrl !== 'string') {
        throw new Error('Each photo must be a base64-encoded image.');
    }

    const match = dataUrl.match(/^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/i);
    if (!match) {
        throw new Error('Photos must be JPEG, PNG, or WebP data URLs.');
    }

    const buffer = Buffer.from(match[1], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
        throw new Error('Each photo must be smaller than 7 MB.');
    }

    return buffer;
};

const uploadImage = (buffer) => {
    if (!process.env.CLOUDINARY_CLOUD_NAME ||
        !process.env.CLOUDINARY_API_KEY ||
        !process.env.CLOUDINARY_API_SECRET) {
        throw new Error('Cloudinary is not configured. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.');
    }

    return new Promise((resolve, reject) => {
        const upload = cloudinary.uploader.upload_stream(
            { folder: 'ghtk/orders', resource_type: 'image' },
            (error, result) => {
                if (error) {
                    reject(error);
                    return;
                }

                if (!result?.secure_url) {
                    reject(new Error('Cloudinary did not return a secure image URL.'));
                    return;
                }

                resolve(result.secure_url);
            }
        );

        upload.end(buffer);
    });
};

const getNextOrderId = async () => {
    const timestamp = Date.now();
    const randomStr = Math.random().toString(36).substring(2, 8);
    const orderId = `${timestamp}-${randomStr}`;

    // Kiểm tra xem orderId đã tồn tại chưa
    const orderRef = db.ref(`orders/${orderId}`);
    const snapshot = await orderRef.once('value');
    
    if (snapshot.exists()) {
        // Nếu đã tồn tại, thử lại với một randomStr mới
        return getNextOrderId();
    }

    return orderId;
};

const createOrder = async (req, res) => {
    try {
        const {
            description,
            orderName,
            packagePhotos,
            price,
            recipient,
            sender
        } = req.body;

        const username = req.user.userName; // Lấy username từ thông tin người dùng đã xác thực

        // Validate required fields
        const missingFields = [];
        if (!orderName) missingFields.push('orderName');
        if (!price) missingFields.push('price');
        if (!recipient) missingFields.push('recipient');
        if (!sender) missingFields.push('sender');

        if (missingFields.length > 0) {
            return res.status(400).json({
                error: `Missing required fields: ${missingFields.join(', ')}`
            });
        }

        // Validate recipient and sender information
        if (!recipient.name || !recipient.phone || !recipient.address ||
            !sender.name || !sender.phone || !sender.address ) {
            return res.status(400).json({
                error: 'Missing recipient or sender information'
            });
        }

        const orderId = await getNextOrderId();
        const orderRef = db.ref(`orders/${orderId}`);

        // Upload ảnh lên Cloudinary để không phụ thuộc filesystem của máy chủ.
        let photoUrls = [];
        if (packagePhotos) {
            const photosArray = typeof packagePhotos === 'string'
                ? [packagePhotos]
                : packagePhotos;

            if (!Array.isArray(photosArray) || photosArray.length > MAX_ORDER_PHOTOS) {
                return res.status(400).json({
                    error: `packagePhotos must contain no more than ${MAX_ORDER_PHOTOS} images.`
                });
            }

            let imageBuffers;
            try {
                imageBuffers = photosArray.map(parseImageDataUrl);
            } catch (error) {
                return res.status(400).json({ error: error.message });
            }

            try {
                photoUrls = await Promise.all(imageBuffers.map(uploadImage));
            } catch (error) {
                console.error('Error uploading order photos to Cloudinary:', error);
                return res.status(502).json({
                    error: 'Could not upload order photos. Check Cloudinary configuration and try again.'
                });
            }
        }

        const orderData = {
            orderId,
            customerId: req.user.idUser,
            customerEmail: req.user.email,
            description,
            orderName,
            packagePhotos: photoUrls,
            price,
            recipient,
            sender,
            username,
            status: 'Chờ xác nhận',
            createdAt: new Date().toISOString(),
            shipperLocation: {
                latitude: null,
                longitude: null,
                updatedAt: null
            }
        };

        await orderRef.set(orderData);

        res.status(201).json({
            message: 'Order created successfully',
            order: orderData
        });
    } catch (error) {
        console.error('Error creating order:', error);
        res.status(500).json({
            error: error.message || 'Failed to create order'
        });
    }
};

export { createOrder };