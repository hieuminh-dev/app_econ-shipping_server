import { db } from '../../config/firebase.js';
import { getDeliveryEstimate, isLocationFresh } from '../../services/deliveryEstimateService.js';
import { getOrderStatusCategory } from '../../utils/orderStatus.js';

const getAdminOrderDeliveryEstimate = async (req, res) => {
    try {
        const snapshot = await db.ref(`orders/${req.params.orderId}`).once('value');
        const order = snapshot.val();
        if (!order) {
            return res.status(404).json({ error: 'Không tìm thấy đơn hàng' });
        }

        if (getOrderStatusCategory(order.status) !== 'shipping') {
            return res.status(409).json({ error: 'Đơn hàng chưa ở trạng thái đang giao' });
        }
        if (!order.recipient?.address || !isLocationFresh(order.shipperLocation?.updatedAt)) {
            return res.status(409).json({
                error: 'Chưa có vị trí GPS shipper mới để ước tính ETA'
            });
        }

        return res.status(200).json(await getDeliveryEstimate({ order }));
    } catch (error) {
        if (error.code === 'DESTINATION_NOT_FOUND') {
            return res.status(422).json({
                error: 'Không xác định được vị trí từ địa chỉ người nhận'
            });
        }
        if (error.code === 'SHIPPER_LOCATION_MISSING') {
            return res.status(409).json({
                error: 'Chưa có vị trí GPS shipper để ước tính ETA'
            });
        }
        if (error.code === 'MAP_PROVIDER_RATE_LIMITED') {
            return res.status(429).json({
                error: 'Dịch vụ bản đồ đang giới hạn yêu cầu. Vui lòng thử lại sau'
            });
        }

        console.error('Admin delivery estimate request failed:', {
            orderId: String(req.params.orderId),
            code: error.code || 'DELIVERY_ESTIMATE_FAILED',
            errorName: error instanceof Error ? error.name : 'UnknownError'
        });
        return res.status(502).json({
            error: 'Không thể tính ETA tuyến đường lúc này. Vui lòng thử lại sau.'
        });
    }
};

export { getAdminOrderDeliveryEstimate };
