import { db } from '../../config/firebase.js';
import { getDeliveryEstimate, isLocationFresh } from '../../services/deliveryEstimateService.js';
import { isOrderOwnedByCustomer } from '../../utils/customerOrderAccess.js';

const ACTIVE_DELIVERY_STATUSES = new Set([
    'approved',
    'delivering',
    'shipped',
    'shipping',
    'đang giao',
    'đang vận chuyển'
]);

const getOrderDeliveryEstimate = async (req, res) => {
    try {
        const orderRef = db.ref(`orders/${req.params.orderId}`);
        const snapshot = await orderRef.once('value');
        const order = snapshot.val();

        if (!order) {
            return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
        }

        if (!isOrderOwnedByCustomer(order, req.user)) {
            return res.status(403).json({ error: 'Bạn không có quyền xem đơn hàng này' });
        }

        if (!ACTIVE_DELIVERY_STATUSES.has(String(order.status || '').toLowerCase())) {
            return res.status(409).json({
                error: 'Đơn hàng chưa ở trạng thái đang giao'
            });
        }

        if (!order.recipient?.address || !order.shipperLocation?.updatedAt ||
            !isLocationFresh(order.shipperLocation.updatedAt)) {
            return res.status(409).json({
                error: 'Chưa có vị trí shipper mới để ước tính thời gian giao'
            });
        }

        const estimate = await getDeliveryEstimate({ order });
        return res.status(200).json(estimate);
    } catch (error) {
        if (error.code === 'DESTINATION_NOT_FOUND') {
            return res.status(422).json({
                error: 'Không xác định được vị trí từ địa chỉ người nhận'
            });
        }
        if (error.code === 'SHIPPER_LOCATION_MISSING') {
            return res.status(409).json({
                error: 'Chưa có vị trí shipper để ước tính thời gian giao'
            });
        }
        if (error.code === 'MAP_PROVIDER_RATE_LIMITED') {
            return res.status(429).json({
                error: 'Dịch vụ bản đồ đang giới hạn yêu cầu. Vui lòng thử lại sau'
            });
        }

        console.error('Delivery estimate request failed:', error.code || error.message);
        return res.status(502).json({
            error: 'Không thể lấy tuyến đường lúc này. Vui lòng thử lại sau.'
        });
    }
};

export { getOrderDeliveryEstimate };
