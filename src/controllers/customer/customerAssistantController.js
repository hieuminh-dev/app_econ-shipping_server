import { db } from '../../config/firebase.js';
import { getOrdersForCustomer } from '../../utils/customerOrderAccess.js';
import { generateOrderAssistantReply } from '../../services/orderAssistantService.js';

const MAX_MESSAGE_LENGTH = 1000;
const MAX_HISTORY_ITEMS = 6;

const askOrderAssistant = async (req, res) => {
    const body = req.body || {};
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message || message.length > MAX_MESSAGE_LENGTH) {
        return res.status(400).json({
            error: `message must contain between 1 and ${MAX_MESSAGE_LENGTH} characters`
        });
    }

    const history = body.history || [];
    if (!Array.isArray(history) || history.length > MAX_HISTORY_ITEMS ||
        history.some((item) =>
            !['user', 'assistant'].includes(item?.role) ||
            typeof item?.text !== 'string' ||
            item.text.length > MAX_MESSAGE_LENGTH
        )) {
        return res.status(400).json({
            error: 'history must contain up to 6 valid conversation messages'
        });
    }

    try {
        const snapshot = await db.ref('orders').once('value');
        const customerOrders = getOrdersForCustomer(snapshot.val(), req.user);
        const safeOrders = customerOrders.slice(-20).map((order) => ({
            orderId: order.orderId,
            orderName: order.orderName,
            price: order.price,
            status: order.status,
            createdAt: order.createdAt
        }));

        const answer = await generateOrderAssistantReply({
            message,
            history,
            orders: safeOrders
        });

        return res.status(200).json({ answer });
    } catch (error) {
        if (error.code === 'AI_NOT_CONFIGURED') {
            return res.status(503).json({
                error: 'Trợ lý AI chưa được cấu hình trên máy chủ'
            });
        }

        console.error('Order assistant request failed:', error.code || error.message);
        return res.status(502).json({
            error: 'Trợ lý chưa thể trả lời lúc này. Vui lòng thử lại sau.'
        });
    }
};

export { askOrderAssistant };
