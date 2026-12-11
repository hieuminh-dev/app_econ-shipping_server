import { getOrderSlaInsights } from './orderSlaService.js';

const normalizeQuestion = (question) => question
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();

export const buildAdminOperationalInsights = (orders, { now = Date.now() } = {}) => {
    const sla = getOrderSlaInsights(orders, { now });
    const shipperStats = new Map();

    sla.analyzedOrders.forEach((order) => {
        if (!order.shipperId || order.category === 'cancelled') return;

        const stats = shipperStats.get(order.shipperId) || {
            shipperId: order.shipperId,
            assignedOrders: 0,
            openOrders: 0,
            deliveredOrders: 0,
            measurableDeliveredOrders: 0,
            deliveredOnTime: 0
        };
        stats.assignedOrders += 1;
        if (order.category === 'completed') {
            stats.deliveredOrders += 1;
            if (order.deliveredOnTime !== null) {
                stats.measurableDeliveredOrders += 1;
                if (order.deliveredOnTime) stats.deliveredOnTime += 1;
            }
        } else {
            stats.openOrders += 1;
        }
        shipperStats.set(order.shipperId, stats);
    });

    const shipperPerformance = [...shipperStats.values()]
        .map((stats) => ({
            ...stats,
            deliveredOnTimeRatePercent: stats.measurableDeliveredOrders
                ? Math.round((stats.deliveredOnTime / stats.measurableDeliveredOrders) * 100)
                : null,
            completionRatePercent: stats.assignedOrders
                ? Math.round((stats.deliveredOrders / stats.assignedOrders) * 100)
                : null
        }))
        .sort((left, right) =>
            (right.deliveredOnTimeRatePercent ?? -1) - (left.deliveredOnTimeRatePercent ?? -1) ||
            right.measurableDeliveredOrders - left.measurableDeliveredOrders ||
            left.shipperId.localeCompare(right.shipperId)
        )
        .slice(0, 30);

    return {
        generatedAt: sla.generatedAt,
        slaHours: sla.slaHours,
        ordersAnalyzed: sla.metrics.totalOrders,
        metrics: sla.metrics,
        hotspots: sla.hotspots,
        busiestAreas: sla.busiestAreas,
        atRiskOrders: sla.atRiskOrders,
        shipperPerformance
    };
};

export const buildAdminCopilotDataAnswer = (question, insights) => {
    const normalized = normalizeQuestion(question);
    const asksArea = /(khu vuc|dia ban|quan nao|vung nao|diem nong|hotspot)/.test(normalized);
    const asksShipper = /(shipper|tai xe|hieu suat|nang suat)/.test(normalized);
    const asksRisk = /(tre|qua han|nguy co|cham|sai sla|don can chu y)/.test(normalized);
    const asksOverview = /(tong quan|bao nhieu don|thong ke|tinh hinh|sla|dung han|thanh cong)/.test(normalized);

    if (asksArea) {
        const asksAreaRisk = /(tre|qua han|nguy co|cham|can chu y|hotspot)/.test(normalized);
        const areas = (asksAreaRisk ? insights.hotspots : insights.busiestAreas).slice(0, 5);
        const evidence = areas.map((hotspot) => ({
            label: hotspot.area,
            value: `${hotspot.openOrders} đơn mở · ${hotspot.overdueOrders} trễ · ${hotspot.atRiskOrders} nguy cơ`,
            referenceIds: []
        }));
        const answer = areas.length
            ? `${asksAreaRisk ? 'Các khu vực cần ưu tiên nhất' : 'Các khu vực có nhiều đơn đang xử lý nhất'} hiện nay: ${areas.map((hotspot) =>
                `${hotspot.area} (${hotspot.openOrders} đơn mở, ${hotspot.overdueOrders} trễ, ${hotspot.atRiskOrders} có nguy cơ)`
            ).join('; ')}.`
            : 'Hiện chưa có đơn đang xử lý để xác định khu vực tập trung.';
        return { intent: 'hotspots', answer, evidence };
    }

    if (asksShipper) {
        const measuredShippers = insights.shipperPerformance
            .filter((shipper) => shipper.measurableDeliveredOrders > 0)
            .slice(0, 5);
        const evidence = measuredShippers.map((shipper) => ({
            label: `Shipper #${shipper.shipperId}`,
            value: `${shipper.deliveredOnTimeRatePercent}% đúng hạn · ${shipper.deliveredOnTime}/${shipper.measurableDeliveredOrders} đơn có mốc giao`,
            referenceIds: []
        }));
        const answer = measuredShippers.length
            ? `Theo các đơn đã giao có đủ mốc thời gian: ${measuredShippers.map((shipper) =>
                `Shipper #${shipper.shipperId} đạt ${shipper.deliveredOnTimeRatePercent}% đúng hạn (${shipper.deliveredOnTime}/${shipper.measurableDeliveredOrders})`
            ).join('; ')}. Chỉ số chưa đủ mốc giao được loại khỏi tỷ lệ.`
            : 'Chưa có đủ dữ liệu thời điểm giao để tính hiệu suất đúng hạn của shipper.';
        return { intent: 'shipper_performance', answer, evidence };
    }

    if (asksRisk) {
        const atRisk = insights.atRiskOrders.slice(0, 5);
        const evidence = [
            { label: 'Đã quá hạn SLA', value: String(insights.metrics.overdueOpenOrders), referenceIds: [] },
            { label: 'Có nguy cơ chạm hạn', value: String(insights.metrics.atRiskOpenOrders), referenceIds: [] },
            ...atRisk.map((order) => ({
                label: `Đơn #${order.orderId}`,
                value: order.riskReason || order.riskLevel,
                referenceIds: [order.orderId]
            }))
        ];
        const answer = atRisk.length
            ? `Có ${insights.metrics.overdueOpenOrders} đơn đang quá hạn và ${insights.metrics.atRiskOpenOrders} đơn có nguy cơ. Cần ưu tiên kiểm tra: ${atRisk.map((order) =>
                `#${order.orderId} (${order.deliveryArea}: ${order.riskReason || order.riskLevel})`
            ).join('; ')}. Đây là cảnh báo theo ngưỡng SLA ${insights.slaHours} giờ, không phải xác suất ML.`
            : 'Hiện không có đơn đang quá hạn hoặc chạm ngưỡng cảnh báo SLA.';
        return { intent: 'delivery_risk', answer, evidence };
    }

    if (asksOverview) {
        const { metrics } = insights;
        return {
            intent: 'operations_summary',
            answer: `Đang theo dõi ${metrics.totalOrders} đơn; ${metrics.overdueOpenOrders} đơn quá hạn và ${metrics.atRiskOpenOrders} đơn có nguy cơ. Tỷ lệ giao thành công là ${metrics.deliverySuccessRatePercent ?? 'chưa đủ dữ liệu'}${metrics.deliverySuccessRatePercent === null ? '' : '%'}; tỷ lệ đúng hạn là ${metrics.onTimeRatePercent ?? 'chưa đủ dữ liệu'}${metrics.onTimeRatePercent === null ? '' : '%'}.`,
            evidence: [
                { label: 'Tổng đơn', value: String(metrics.totalOrders), referenceIds: [] },
                { label: 'Quá hạn', value: String(metrics.overdueOpenOrders), referenceIds: [] },
                { label: 'Có nguy cơ', value: String(metrics.atRiskOpenOrders), referenceIds: [] },
                { label: 'Giao đúng hạn', value: metrics.onTimeRatePercent === null ? 'Chưa đủ dữ liệu' : `${metrics.onTimeRatePercent}%`, referenceIds: [] }
            ]
        };
    }

    return null;
};
