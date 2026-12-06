export const isOrderOwnedByCustomer = (order, customer) => {
    if (!order || !customer) {
        return false;
    }

    if (order.customerId !== undefined && order.customerId !== null) {
        return String(order.customerId) === String(customer.idUser);
    }

    if (order.customerEmail) {
        return order.customerEmail.toLowerCase() === customer.email?.toLowerCase();
    }

    return order.username === customer.username;
};

export const getOrdersForCustomer = (orders, customer) => {
    if (!orders) {
        return [];
    }

    return Object.entries(orders)
        .filter(([, order]) => isOrderOwnedByCustomer(order, customer))
        .map(([orderId, order]) => ({ orderId, ...order }))
        .sort((left, right) =>
            String(right.createdAt || '').localeCompare(String(left.createdAt || ''))
        );
};
