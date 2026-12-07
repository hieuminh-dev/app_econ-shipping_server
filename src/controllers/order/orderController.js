import { db } from '../../config/firebase.js';
import { v2 as cloudinary } from 'cloudinary';
import { validateCreateOrderInput } from '../../utils/orderValidation.js';
import { getOrderPhotoUploadOptions } from '../../utils/orderPhotoStorage.js';

const MAX_IMAGE_BYTES = 7 * 1024 * 1024;
const MAX_ORDER_PHOTOS = 4;

const getCloudinaryError = (error) =>
    error?.error && typeof error.error === 'object' ? error.error : error;

const getSafeProviderMessage = (error, credentials) => {
    const providerError = getCloudinaryError(error);
    let message = typeof providerError?.message === 'string'
        ? providerError.message
        : 'Unknown Cloudinary error';

    [credentials.api_key, credentials.api_secret].forEach((credential) => {
        if (credential) {
            message = message.split(credential).join('[redacted]');
        }
    });

    return message.slice(0, 300);
};

const getUploadFailureDiagnostics = async (error, credentials, imageSizesBytes) => {
    const providerError = getCloudinaryError(error);
    const diagnostics = {
        provider: 'cloudinary',
        cloudName: credentials.cloud_name || null,
        credentialsConfigured: {
            apiKey: Boolean(credentials.api_key),
            apiSecret: Boolean(credentials.api_secret)
        },
        imageSizesBytes,
        errorName: typeof providerError?.name === 'string' ? providerError.name : null,
        providerCode: typeof providerError?.code === 'string' ? providerError.code : null,
        httpCode: Number.isInteger(providerError?.http_code) ? providerError.http_code : null,
        requestId: typeof providerError?.request_id === 'string'
            ? providerError.request_id
            : null,
        providerMessage: getSafeProviderMessage(error, credentials)
    };

    if (diagnostics.httpCode === 403) {
        try {
            const pingResult = await cloudinary.api.ping();
            diagnostics.cloudinaryPing = {
                status: 'ok',
                providerStatus: pingResult?.status || null
            };
        } catch (pingError) {
            const pingProviderError = getCloudinaryError(pingError);

            diagnostics.cloudinaryPing = {
                status: 'failed',
                httpCode: Number.isInteger(pingProviderError?.http_code)
                    ? pingProviderError.http_code
                    : null,
                requestId: typeof pingProviderError?.request_id === 'string'
                    ? pingProviderError.request_id
                    : null,
                providerMessage: getSafeProviderMessage(pingProviderError, credentials)
            };
        }
    }

    return diagnostics;
};

const parseImageDataUrl = (dataUrl) => {
    if (typeof dataUrl !== 'string') {
        throw new Error('Each photo must be a base64-encoded image.');
    }

    const match = dataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i);
    if (!match) {
        throw new Error('Photos must be JPEG, PNG, or WebP data URLs.');
    }

    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > MAX_IMAGE_BYTES) {
        throw new Error('Each photo must be smaller than 7 MB.');
    }

    return {
        buffer,
        mimeType: match[1].toLowerCase()
    };
};

const uploadImage = async (buffer, mimeType, orderId, photoIndex) => {
    const config = {
        cloud_name: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
        api_key: process.env.CLOUDINARY_API_KEY?.trim(),
        api_secret: process.env.CLOUDINARY_API_SECRET?.trim()
    };
    if (!config.cloud_name || !config.api_key || !config.api_secret) {
        const error = new Error('Cloudinary is not configured on the server.');
        error.code = 'CLOUDINARY_NOT_CONFIGURED';
        throw error;
    }

    cloudinary.config(config);

    const dataUri = `data:${mimeType};base64,${buffer.toString('base64')}`;
    const result = await cloudinary.uploader.upload(
        dataUri,
        getOrderPhotoUploadOptions(orderId, photoIndex)
    );

    if (!result?.secure_url) {
        throw new Error('Cloudinary did not return a secure image URL.');
    }

    return result.secure_url;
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

        const validationError = validateCreateOrderInput({
            orderName,
            price,
            recipient,
            sender
        });
        if (validationError) {
            return res.status(400).json({ error: validationError });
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
                photoUrls = await Promise.all(
                    imageBuffers.map(({ buffer, mimeType }, index) =>
                        uploadImage(buffer, mimeType, orderId, index)
                    )
                );
            } catch (error) {
                const credentials = {
                    cloud_name: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
                    api_key: process.env.CLOUDINARY_API_KEY?.trim(),
                    api_secret: process.env.CLOUDINARY_API_SECRET?.trim()
                };
                const diagnostics = await getUploadFailureDiagnostics(
                    error,
                    credentials,
                    imageBuffers.map(({ buffer }) => buffer.length)
                );
                console.error('Error uploading order photos to Cloudinary:', diagnostics);
                const isNotConfigured = error.code === 'CLOUDINARY_NOT_CONFIGURED';
                return res.status(isNotConfigured ? 503 : 502).json({
                    code: isNotConfigured ? 'CLOUDINARY_NOT_CONFIGURED' : 'CLOUDINARY_UPLOAD_FAILED',
                    error: isNotConfigured
                        ? 'Dịch vụ lưu ảnh chưa được cấu hình trên máy chủ. Vui lòng liên hệ quản trị viên.'
                        : 'Không thể tải ảnh lên dịch vụ lưu trữ. Vui lòng thử lại sau.'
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
            price: Number(price),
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