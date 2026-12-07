export const isOrderAssignedToShipper = (order, shipperId) => {
    if (order?.shipperId === null || order?.shipperId === undefined ||
        shipperId === null || shipperId === undefined) {
        return false;
    }

    const assignedId = Number(order.shipperId);
    const requestedId = Number(shipperId);
    return Number.isFinite(assignedId) &&
        Number.isFinite(requestedId) &&
        assignedId === requestedId;
};
