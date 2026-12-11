import { randomUUID } from 'node:crypto';
import { db } from '../../config/firebase.js';
import { generateAdminCopilotReply } from '../../services/adminCopilotService.js';
import { DEFAULT_GEMINI_MODEL } from '../../services/geminiApiService.js';
import {
    buildAdminCopilotDataAnswer,
    buildAdminOperationalInsights
} from '../../services/adminOperationalInsightsService.js';
import { getOrderSlaInsights } from '../../services/orderSlaService.js';

const loadOrders = async () => {
    const snapshot = await db.ref('orders').once('value');
    const value = snapshot.val();
    if (!value) return [];
    return Object.entries(value).map(([orderId, order]) => ({ ...order, orderId }));
};

const buildGeminiSafeSummary = (insights) => ({
    generatedAt: insights.generatedAt,
    slaHours: insights.slaHours,
    ordersAnalyzed: insights.ordersAnalyzed,
    metrics: insights.metrics
});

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

        const insights = buildAdminOperationalInsights(await loadOrders());
        const dataAnswer = buildAdminCopilotDataAnswer(question.trim(), insights);
        if (dataAnswer) {
            return res.status(200).json({
                ...dataAnswer,
                requestId,
                generatedAt: insights.generatedAt,
                ordersAnalyzed: insights.ordersAnalyzed,
                source: 'verified_order_metrics'
            });
        }

        const answer = await generateAdminCopilotReply({
            question: question.trim(),
            insights: buildGeminiSafeSummary(insights),
            requestId
        });
        return res.status(200).json({
            answer,
            requestId,
            intent: 'general_summary',
            generatedAt: insights.generatedAt,
            ordersAnalyzed: insights.ordersAnalyzed,
            source: 'gemini_summary'
        });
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
