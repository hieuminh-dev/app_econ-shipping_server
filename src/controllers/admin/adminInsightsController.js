import { randomUUID } from 'node:crypto';
import { db } from '../../config/firebase.js';
import { generateAdminCopilotReply } from '../../services/adminCopilotService.js';
import { DEFAULT_GEMINI_MODEL } from '../../services/geminiApiService.js';
import { DEFAULT_ORDER_SLA_HOURS, getOrderSlaInsights } from '../../services/orderSlaService.js';

const loadOrders = async () => {
    const snapshot = await db.ref('orders').once('value');
    const value = snapshot.val();
    if (!value) return [];
    return Object.entries(value).map(([orderId, order]) => ({ ...order, orderId }));
};

const getSlaDashboard = async (req, res) => {
    try {
        const orders = await loadOrders();
        const dashboard = getOrderSlaInsights(orders);
        delete dashboard.analyzedOrders;
        return res.status(200).json(dashboard);
    } catch (error) {
        console.error('Error generating SLA dashboard:', {
            errorName: error instanceof Error ? error.name : 'UnknownError'
        });
        return res.status(500).json({ error: 'Không thể tổng hợp dữ liệu SLA lúc này.' });
    }
};

const buildCopilotInsights = (orders) => {
    const sla = getOrderSlaInsights(orders);
    const areaCounts = new Map();
    const shipperStats = new Map();

    sla.analyzedOrders.forEach((order) => {
        if (order.category !== 'cancelled') {
            areaCounts.set(order.deliveryArea, (areaCounts.get(order.deliveryArea) || 0) + 1);
        }
        if (!order.shipperId) return;

        const stats = shipperStats.get(order.shipperId) || {
            assigned: 0,
            delivered: 0,
            measurableDelivered: 0,
            deliveredOnTime: 0
        };
        stats.assigned += 1;
        if (order.category === 'completed') {
            stats.delivered += 1;
            if (order.deliveredOnTime !== null) {
                stats.measurableDelivered += 1;
                if (order.deliveredOnTime) stats.deliveredOnTime += 1;
            }
        }
        shipperStats.set(order.shipperId, stats);
    });

    const sortedShippers = [...shipperStats.entries()]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([, stats], index) => ({
            label: `Shipper ${index + 1}`,
            ...stats,
            deliveredOnTimeRatePercent: stats.measurableDelivered
                ? Math.round((stats.deliveredOnTime / stats.measurableDelivered) * 100)
                : null
        }));

    return {
        slaHours: DEFAULT_ORDER_SLA_HOURS,
        metrics: sla.metrics,
        lateOrAtRiskOrders: sla.atRiskOrders.slice(0, 30).map((order) => ({
            orderId: order.orderId,
            status: order.category,
            deliveryArea: order.deliveryArea,
            expectedDeliveryAt: order.expectedDeliveryAt,
            riskLevel: order.riskLevel,
            riskReason: order.riskReason
        })),
        busiestDeliveryAreas: [...areaCounts.entries()]
            .map(([area, orderCount]) => ({ area, orderCount }))
            .sort((left, right) => right.orderCount - left.orderCount)
            .slice(0, 15),
        shipperPerformance: sortedShippers.slice(0, 30)
    };
};

const askAdminCopilot = async (req, res) => {
    const requestId = randomUUID();
    try {
        const question = req.body?.question;
        if (typeof question !== 'string' || !question.trim() || question.length > 1500) {
            return res.status(400).json({
                error: 'Nhập câu hỏi từ 1 đến 1.500 ký tự.',
                requestId
            });
        }

        const insights = buildCopilotInsights(await loadOrders());
        const answer = await generateAdminCopilotReply({
            question: question.trim(),
            insights,
            requestId
        });
        return res.status(200).json({ answer, requestId });
    } catch (error) {
        const isNotConfigured = error?.code === 'AI_NOT_CONFIGURED';
        console.error('Admin Copilot request failed:', {
            requestId,
            code: error?.code || 'ADMIN_COPILOT_ERROR',
            model: error?.model || process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
            providerHttpStatus: error?.providerHttpStatus || null,
            providerStatus: error?.providerStatus || null,
            providerReasons: error?.providerReasons || [],
            providerMessage: error?.providerMessage || null,
            attemptedModels: error?.attemptedModels || [error?.model || process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL],
            retryBudgetExhausted: Boolean(error?.retryBudgetExhausted),
            errorName: error instanceof Error ? error.name : 'UnknownError'
        });
        return res.status(isNotConfigured ? 503 : 502).json({
            error: isNotConfigured
                ? 'Trợ lý AI chưa được cấu hình trên máy chủ.'
                : 'Admin Copilot chưa thể trả lời lúc này.',
            requestId
        });
    }
};

export { getSlaDashboard, askAdminCopilot };
