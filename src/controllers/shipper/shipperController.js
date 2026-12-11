import { db } from '../../config/firebase.js';
import { isOrderAssignedToShipper } from '../../utils/shipperOrderAccess.js';
import { getOrderStatusCategory } from '../../utils/orderStatus.js';
import { parseImageDataUrl } from '../../utils/imageDataUrl.js';
import { getDeliveryProofUploadOptions } from '../../utils/orderPhotoStorage.js';
import { uploadCloudinaryImage } from '../../services/cloudinaryImageService.js';
import {
    notifyCustomerOfOrderStatus,
    notifyAdminsOfOrderStatus
} from '../../services/orderNotificationService.js';

const isValidCoordinate = (value, min, max) => {
    if (value === null || value === undefined || value === '') {
        return false;
    }

    const coordinate = Number(value);
    return Number.isFinite(coordinate) && coordinate >= min && coordinate <= max;
};

// Cập nhật vị trí của shipper cho một đơn hàng
const updateShipperLocation = async (req, res) => {
    try {
        const { orderId } = req.params;
        const { latitude, longitude } = req.body;

        if (!isValidCoordinate(latitude, -90, 90) ||
            !isValidCoordinate(longitude, -180, 180)) {
            return res.status(400).json({
                error: 'Vui lòng cung cấp vị trí (latitude và longitude)'
            });
        }

        const orderRef = db.ref(`orders/${orderId}`);
        const snapshot = await orderRef.once('value');
        const orderData = snapshot.val();

        if (!orderData) {
            return res.status(404).json({
                error: 'Không tìm thấy đơn hàng'
            });
        }

        // Kiểm tra xem shipper có được phân công cho đơn hàng này không
        if (!isOrderAssignedToShipper(orderData, req.user.idUser)) {
            return res.status(403).json({
                error: 'Bạn không được phân công cho đơn hàng này'
            });
        }

        // Cập nhật vị trí shipper
        await orderRef.update({
            shipperLocation: {
                latitude,
                longitude,
                updatedAt: Date.now()
            }
        });

        res.status(200).json({
            message: 'Đã cập nhật vị trí thành công'
        });
    } catch (error) {
        console.error('Error updating shipper location:', error);
        res.status(500).json({
            error: error.message || 'Không thể cập nhật vị trí'
        });
    }
};

// Cập nhật vị trí của shipper định kỳ (mỗi phút)
const updateShipperLocationPeriodic = async (req, res) => {
    try {
        // Handle both formats: {latitude, longitude} or {location: {lat, long}}
        let latitude, longitude;
        
        if (req.body.location) {
            // Format from client: {location: {lat, long}}
            latitude = req.body.location.lat;
            longitude = req.body.location.long;
        } else {
            // Original format: {latitude, longitude}
            latitude = req.body.latitude;
            longitude = req.body.longitude;
        }
        
        if (!isValidCoordinate(latitude, -90, 90) ||
            !isValidCoordinate(longitude, -180, 180)) {
            return res.status(400).json({
                error: 'Vui lòng cung cấp vị trí (latitude/lat và longitude/long)'
            });
        }

        // Lấy thông tin user từ middleware
        const shipperId = req.user.idUser;
        
        // Tạo dữ liệu vị trí
        const locationData = {
            latitude,
            longitude,
            updatedAt: Date.now()
        };
        
        // Không cần cập nhật vị trí hiện tại của shipper vào một đơn hàng cụ thể
        // vì chúng ta sẽ cập nhật cho tất cả các đơn hàng được gán cho shipper này
        
        // Cập nhật vị trí shipper cho tất cả các đơn hàng đang được shipper này giao
        const ordersRef = db.ref('orders');
        const snapshot = await ordersRef.once('value');
        const orders = snapshot.val();
        
        // Khởi tạo mảng để lưu các promise cập nhật vị trí
        const updatePromises = [];
        
        if (orders) {
            Object.entries(orders).forEach(([orderId, orderData]) => {
                if (isOrderAssignedToShipper(orderData, shipperId) &&
                    getOrderStatusCategory(orderData.status) === 'shipping') {
                    const orderRef = db.ref(`orders/${orderId}`);
                    // Cập nhật vị trí shipper trong đơn hàng với đúng cấu trúc
                    updatePromises.push(orderRef.update({
                        shipperLocation: {
                            latitude: locationData.latitude,
                            longitude: locationData.longitude,
                            updatedAt: locationData.updatedAt
                        }
                    }));
                }
            });
            
            if (updatePromises.length > 0) {
                await Promise.all(updatePromises);
            }
        }

        // Trả về kết quả thành công
        const updatedCount = updatePromises.length;
        
        res.status(200).json({
            message: 'Đã cập nhật vị trí shipper thành công',
            updatedOrders: updatedCount,
            location: {
                latitude: locationData.latitude,
                longitude: locationData.longitude,
                updatedAt: locationData.updatedAt
            }
        });
    } catch (error) {
        console.error('Error updating shipper location:', error);
        res.status(500).json({
            error: error.message || 'Không thể cập nhật vị trí shipper'
        });
    }
};

// Lấy danh sách đơn hàng được phân công cho shipper
const getAssignedOrders = async (req, res) => {
    try {
        const ordersRef = db.ref('orders');
        const snapshot = await ordersRef.once('value');
        const orders = snapshot.val();

        if (!orders) {
            return res.status(200).json({
                orders: []
            });
        }

        // Lấy thông tin user từ bảng users
        const email = req.user.email;
        const encodedEmail = email.replace(/\./g, '_dot_').replace(/@/g, '_at_');
        const userRef = db.ref(`users/${encodedEmail}`);
        const userSnapshot = await userRef.once('value');
        const userData = userSnapshot.val();

        if (!userData || !userData.idUser) {
            return res.status(403).json({
                error: 'User information not found'
            });
        }
        console.log('User Data:', userData.idUser, typeof userData.idUser);
        
        const assignedOrders = Object.entries(orders)
            .filter(([_, orderData]) => {
                console.log('Order ShipperId:', orderData.shipperId, typeof orderData.shipperId);
                return Number(orderData.shipperId) === Number(userData.idUser);
            })
            .map(([orderId, orderData]) => ({
                orderId,
                ...orderData
            }));
        console.log('Assigned Orders:', assignedOrders);
            
        res.status(200).json({
            orders: assignedOrders
        });
    } catch (error) {
        console.error('Error getting assigned orders:', error);
        res.status(500).json({
            error: error.message || 'Failed to get assigned orders'
        });
    }
};

// Cập nhật trạng thái đơn hàng
const updateOrderStatus = async (req, res) => {
    try {
        const { orderId } = req.params;
        const { status, deliveryProofPhoto } = req.body || {};
        if (typeof status !== 'string' || !['Đang giao', 'Đã giao'].includes(status.trim())) {
            return res.status(400).json({
                error: 'Trạng thái đơn hàng không hợp lệ'
            });
        }
        const nextStatus = status.trim();

        const orderRef = db.ref(`orders/${orderId}`);
        const snapshot = await orderRef.once('value');
        const orderData = snapshot.val();

        if (!orderData) {
            return res.status(404).json({
                error: 'Order not found'
            });
        }

        // Lấy thông tin user từ bảng users
        const email = req.user.email;
        const encodedEmail = email.replace(/\./g, '_dot_').replace(/@/g, '_at_');
        const userRef = db.ref(`users/${encodedEmail}`);
        const userSnapshot = await userRef.once('value');
        const userData = userSnapshot.val();

        if (!userData || !userData.idUser) {
            return res.status(403).json({
                error: 'User information not found'
            });
        }

        // Kiểm tra xem đơn hàng có được phân công cho shipper với shipperId = idUser không
        if (!isOrderAssignedToShipper(orderData, userData.idUser)) {
            return res.status(403).json({
                error: 'You are not assigned to this order'
            });
        }

        const currentCategory = getOrderStatusCategory(orderData.status);
        if (nextStatus === 'Đang giao' && !['pending', 'shipping'].includes(currentCategory)) {
            return res.status(409).json({
                error: 'Đơn hàng không thể chuyển sang trạng thái đang giao'
            });
        }
        if (nextStatus === 'Đã giao' && currentCategory !== 'shipping') {
            return res.status(409).json({
                error: 'Chỉ có thể hoàn tất đơn hàng đang giao'
            });
        }

        const updatedAt = Date.now();
        const orderUpdate = {
            status: nextStatus,
            statusUpdatedAt: updatedAt
        };
        if (nextStatus === 'Đang giao' && !orderData.shippingStartedAt) {
            orderUpdate.shippingStartedAt = updatedAt;
        }

        if (nextStatus === 'Đã giao') {
            let parsedPhoto;
            try {
                parsedPhoto = parseImageDataUrl(deliveryProofPhoto, 5 * 1024 * 1024);
            } catch (error) {
                return res.status(400).json({
                    error: error.message || 'Vui lòng đính kèm ảnh xác nhận giao hàng'
                });
            }

            try {
                const photoUrl = await uploadCloudinaryImage({
                    ...parsedPhoto,
                    orderId,
                    photoIndex: 0,
                    uploadOptions: getDeliveryProofUploadOptions(orderId),
                    credentials: {
                        cloud_name: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
                        api_key: process.env.CLOUDINARY_API_KEY?.trim(),
                        api_secret: process.env.CLOUDINARY_API_SECRET?.trim()
                    }
                });
                orderUpdate.deliveredAt = updatedAt;
                orderUpdate.deliveryProof = {
                    type: 'photo',
                    photoUrl,
                    capturedAt: new Date(updatedAt).toISOString(),
                    shipperId: userData.idUser
                };
            } catch (error) {
                console.error('Delivery proof upload failed:', {
                    orderId,
                    code: error.code || 'DELIVERY_PROOF_UPLOAD_FAILED',
                    httpStatus: error.http_code || null,
                    errorName: error instanceof Error ? error.name : 'UnknownError'
                });
                return res.status(error.code === 'CLOUDINARY_NOT_CONFIGURED' ? 503 : 502).json({
                    error: 'Không thể lưu ảnh xác nhận giao hàng. Đơn hàng chưa được hoàn tất.'
                });
            }
        }

        await orderRef.update(orderUpdate);
        void notifyCustomerOfOrderStatus(orderData, nextStatus);
        void notifyAdminsOfOrderStatus(orderId, nextStatus);
        return res.status(200).json({
            message: 'Order status updated successfully',
            order: { ...orderData, ...orderUpdate }
        });
    } catch (error) {
        console.error('Error updating order status:', error);
        res.status(500).json({
            error: error.message || 'Failed to update order status'
        });
    }
};

// Xem chi tiết đơn hàng
const getOrderDetails = async (req, res) => {
    try {
        const { orderId } = req.params;

        const orderRef = db.ref(`orders/${orderId}`);
        const snapshot = await orderRef.once('value');
        const orderData = snapshot.val();

        if (!orderData) {
            return res.status(404).json({
                error: 'Order not found'
            });
        }

        // Lấy thông tin user từ bảng users
        const email = req.user.email;
        const encodedEmail = email.replace(/\./g, '_dot_').replace(/@/g, '_at_');
        const userRef = db.ref(`users/${encodedEmail}`);
        const userSnapshot = await userRef.once('value');
        const userData = userSnapshot.val();

        if (!userData || !userData.idUser) {
            return res.status(403).json({
                error: 'User information not found'
            });
        }

        // Kiểm tra xem đơn hàng có được phân công cho shipper với shipperId = idUser không
        if (!isOrderAssignedToShipper(orderData, userData.idUser)) {
            return res.status(403).json({
                error: 'You are not assigned to this order'
            });
        }

        res.status(200).json({
            order: {
                orderId,
                ...orderData
            }
        });
    } catch (error) {
        console.error('Error getting order details:', error);
        res.status(500).json({
            error: error.message || 'Failed to get order details'
        });
    }
};

export { getAssignedOrders, updateOrderStatus, getOrderDetails, updateShipperLocation, updateShipperLocationPeriodic };