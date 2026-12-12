import { getOrderStatusCategory } from '../utils/orderStatus.js';
import { getDistanceMeters } from './shipperMapService.js';

const getPriorityRank = (stop) => {
    if (getOrderStatusCategory(stop.status) === 'shipping') return 0;
    if (stop.riskLevel === 'overdue') return 1;
    if (stop.riskLevel === 'at_risk') return 2;
    if (stop.riskLevel === 'unknown') return 3;
    return 4;
};

const getRecommendationReason = (stop, priorityRank) => {
    if (priorityRank === 0) return 'Ưu tiên tiếp tục đơn đang giao';
    if (priorityRank === 1) return 'Ưu tiên vì đã quá hạn SLA';
    if (priorityRank === 2) return 'Ưu tiên vì đang gần hạn SLA';
    if (priorityRank === 3) return 'Thiếu dữ liệu thời gian để đánh giá SLA';
    return 'Đang trong hạn SLA; chọn theo khoảng cách gần nhất';
};

export const recommendRouteStops = (origin, stops) => {
    const remaining = [...stops];
    const orderedStops = [];
    let currentLocation = origin;

    while (remaining.length) {
        remaining.sort((left, right) => {
            const priorityDifference = getPriorityRank(left) - getPriorityRank(right);
            if (priorityDifference) return priorityDifference;
            return getDistanceMeters(currentLocation, left.location) -
                getDistanceMeters(currentLocation, right.location);
        });

        const stop = remaining.shift();
        const priorityRank = getPriorityRank(stop);
        orderedStops.push({
            ...stop,
            recommendationReason: getRecommendationReason(stop, priorityRank)
        });
        currentLocation = stop.location;
    }

    return orderedStops;
};

export const orderRouteStops = (stops, orderedIds) => {
    if (!Array.isArray(orderedIds) || orderedIds.length !== stops.length) {
        throw Object.assign(new Error('Thứ tự điểm giao không hợp lệ. Vui lòng tải lại tuyến.'), {
            statusCode: 400,
            code: 'INVALID_ROUTE_ORDER'
        });
    }

    const byId = new Map(stops.map((stop) => [String(stop.orderId), stop]));
    const normalizedIds = orderedIds.map(String);
    if (new Set(normalizedIds).size !== stops.length ||
        normalizedIds.some((orderId) => !byId.has(orderId))) {
        throw Object.assign(new Error('Danh sách điểm giao đã thay đổi. Vui lòng tải lại tuyến.'), {
            statusCode: 409,
            code: 'STALE_ROUTE_ORDER'
        });
    }

    return normalizedIds.map((orderId) => ({
        ...byId.get(orderId),
        recommendationReason: 'Thứ tự do shipper chọn'
    }));
};
