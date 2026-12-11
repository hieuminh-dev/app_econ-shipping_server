import { getOrderStatusCategory } from '../utils/orderStatus.js';
import { isLocationFresh } from './deliveryEstimateService.js';

export const DEFAULT_ORDER_SLA_HOURS = 48;

const toTimestamp = (value) => {
    if (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 8.64e15) return value;
    if (typeof value !== 'string' || !value.trim()) return null;

    const numericValue = Number(value);
    if (Number.isFinite(numericValue)) return numericValue;

    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : null;
};

const getDeliveryArea = (address) => {
    if (typeof address !== 'string') return 'Chưa xác định';
    const parts = address.split(',').map((part) => part.trim()).filter(Boolean);
    return parts.length >= 2
        ? parts.slice(-Math.min(parts.length - 1, 2)).join(', ').slice(0, 80)
        : 'Chưa xác định';
};

const isValidCoordinate = (value, min, max) => {
    if ((typeof value !== 'number' && typeof value !== 'string') ||
        (typeof value === 'string' && !value.trim())) return false;
    const coordinate = Number(value);
    return Number.isFinite(coordinate) && coordinate >= min && coordinate <= max;
};

const getRisk = ({ category, deadline, now, createdAt }) => {
    if (category === 'completed' || category === 'cancelled') return null;
    const remaining = deadline - now;
    const elapsedSlaPercent = Math.min(100, Math.max(0, Math.round(((now - createdAt) / (deadline - createdAt)) * 100)));
    if (remaining <= 0) {
        return {
            level: 'overdue',
            reason: 'Đã vượt quá hạn SLA 48 giờ',
            hoursRemaining: Math.floor(remaining / 3600000),
            elapsedSlaPercent
        };
    }

    const elapsedRatio = (now - createdAt) / (deadline - createdAt);
    if (remaining <= 12 * 3600000 || elapsedRatio >= 0.75) {
        return {
            level: 'at_risk',
            reason: remaining <= 12 * 3600000
                ? 'Còn không quá 12 giờ trước hạn SLA'
                : 'Đã sử dụng ít nhất 75% thời gian SLA',
            hoursRemaining: Math.ceil(remaining / 3600000),
            elapsedSlaPercent
        };
    }

    return {
        level: 'on_track',
        reason: 'Còn trong thời hạn SLA',
        hoursRemaining: Math.ceil(remaining / 3600000),
        elapsedSlaPercent
    };
};

export const getOrderSlaInsights = (orders, { now = Date.now(), slaHours = DEFAULT_ORDER_SLA_HOURS } = {}) => {
    const slaMs = slaHours * 3600000;
    const analyzedOrders = orders.map((order) => {
        const createdAt = toTimestamp(order.createdAt);
        const category = getOrderStatusCategory(order.status);
        const deadline = createdAt === null ? null : createdAt + slaMs;
        const risk = deadline === null || createdAt === null
            ? null
            : getRisk({ category, deadline, now, createdAt });
        const deliveredAt = toTimestamp(order.deliveredAt) ??
            (category === 'completed' ? toTimestamp(order.statusUpdatedAt) : null);
        const deliveryArea = getDeliveryArea(order.recipient?.address);
        const statusUpdatedAt = toTimestamp(order.statusUpdatedAt) ?? createdAt;
        const statusAgeHours = statusUpdatedAt === null
            ? null
            : Math.max(0, Math.floor((now - statusUpdatedAt) / 3600000));
        const hasValidShipperLocation =
            isValidCoordinate(order.shipperLocation?.latitude, -90, 90) &&
            isValidCoordinate(order.shipperLocation?.longitude, -180, 180);
        const hasRecipientAddress = typeof order.recipient?.address === 'string' &&
            Boolean(order.recipient.address.trim());
        const shipperLocationFresh = isLocationFresh(order.shipperLocation?.updatedAt, now);
        const canEstimateRoute = category === 'shipping' && hasRecipientAddress &&
            hasValidShipperLocation && shipperLocationFresh;
        const riskFactors = [];

        if (risk?.reason) riskFactors.push(risk.reason);
        if (category === 'shipping' && !canEstimateRoute) {
            const etaUnavailableReason = !hasRecipientAddress
                ? 'Thiếu địa chỉ nhận nên chưa thể tính ETA theo tuyến'
                : !hasValidShipperLocation
                    ? 'Chưa có tọa độ GPS shipper hợp lệ; ETA theo tuyến chưa sẵn sàng'
                    : 'Vị trí GPS shipper đã cũ quá 15 phút; ETA theo tuyến chưa sẵn sàng';
            riskFactors.push(etaUnavailableReason);
        }

        return {
            orderId: String(order.orderId ?? ''),
            status: order.status || 'Không rõ',
            category,
            deliveryArea,
            shipperId: order.shipperId ? String(order.shipperId) : null,
            expectedDeliveryAt: deadline === null ? null : new Date(deadline).toISOString(),
            deliveredAt: deliveredAt === null ? null : new Date(deliveredAt).toISOString(),
            deliveredOnTime: category === 'completed' && deadline !== null && deliveredAt !== null
                ? deliveredAt <= deadline
                : null,
            riskLevel: risk?.level || (deadline === null && category !== 'completed' && category !== 'cancelled'
                ? 'unknown'
                : 'closed'),
            riskReason: risk?.reason || (deadline === null && category !== 'completed' && category !== 'cancelled'
                ? 'Thiếu thời gian tạo đơn để tính hạn SLA'
                : null),
            hoursRemaining: risk?.hoursRemaining ?? null,
            elapsedSlaPercent: risk?.elapsedSlaPercent ?? null,
            riskFactors,
            statusAgeHours,
            canEstimateRoute,
            shipperLocationUpdatedAt: order.shipperLocation?.updatedAt ?? null
        };
    });

    const openOrders = analyzedOrders.filter((order) =>
        order.category !== 'completed' && order.category !== 'cancelled'
    );
    const deliveredOrders = analyzedOrders.filter((order) => order.category === 'completed');
    const eligibleOrders = analyzedOrders.filter((order) => order.category !== 'cancelled');
    const measurableDeliveredOrders = deliveredOrders.filter((order) => order.deliveredOnTime !== null);
    const overdueOrders = openOrders.filter((order) => order.riskLevel === 'overdue');
    const atRiskOrders = openOrders.filter((order) => order.riskLevel === 'at_risk');
    const onTimeCount = measurableDeliveredOrders.filter((order) => order.deliveredOnTime).length;
    const areaGroups = new Map();

    openOrders.forEach((order) => {
        const area = order.deliveryArea;
        const group = areaGroups.get(area) || { area, openOrders: 0, overdueOrders: 0, atRiskOrders: 0 };
        group.openOrders += 1;
        if (order.riskLevel === 'overdue') group.overdueOrders += 1;
        if (order.riskLevel === 'at_risk') group.atRiskOrders += 1;
        areaGroups.set(area, group);
    });

    const areaSummaries = [...areaGroups.values()]
        .map((group) => ({
            ...group,
            riskRatePercent: group.openOrders
                ? Math.round(((group.overdueOrders + group.atRiskOrders) / group.openOrders) * 100)
                : 0
        }));
    const hotspots = areaSummaries
        .map((group) => ({
            ...group,
            priorityScore: group.overdueOrders * 3 + group.atRiskOrders * 2 + group.openOrders
        }))
        .sort((left, right) =>
            right.priorityScore - left.priorityScore ||
            right.openOrders - left.openOrders ||
            left.area.localeCompare(right.area, 'vi')
        )
        .slice(0, 10)
        .map(({ priorityScore, ...hotspot }) => hotspot);
    const busiestAreas = areaSummaries
        .sort((left, right) =>
            right.openOrders - left.openOrders ||
            right.overdueOrders - left.overdueOrders ||
            left.area.localeCompare(right.area, 'vi')
        )
        .slice(0, 10);

    return {
        slaHours,
        generatedAt: new Date(now).toISOString(),
        metrics: {
            totalOrders: analyzedOrders.length,
            eligibleOrders: eligibleOrders.length,
            deliveredOrders: deliveredOrders.length,
            deliverySuccessRatePercent: eligibleOrders.length
                ? Math.round((deliveredOrders.length / eligibleOrders.length) * 100)
                : null,
            measurableDeliveredOrders: measurableDeliveredOrders.length,
            deliveredOnTime: onTimeCount,
            deliveredLate: measurableDeliveredOrders.length - onTimeCount,
            onTimeRatePercent: measurableDeliveredOrders.length
                ? Math.round((onTimeCount / measurableDeliveredOrders.length) * 100)
                : null,
            overdueOpenOrders: overdueOrders.length,
            atRiskOpenOrders: atRiskOrders.length
        },
        hotspots,
        busiestAreas,
        atRiskOrders: [...overdueOrders, ...atRiskOrders]
            .sort((left, right) => (left.hoursRemaining ?? 0) - (right.hoursRemaining ?? 0))
            .slice(0, 50),
        analyzedOrders
    };
};
