import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRouteOptions, isLocationFresh } from '../src/services/deliveryEstimateService.js';
import {
    getOrdersForCustomer,
    isOrderOwnedByCustomer
} from '../src/utils/customerOrderAccess.js';
import { serializeUser } from '../src/utils/userSerialization.js';

test('customer order access scopes new orders by id and legacy orders by email or username', () => {
    const customer = { idUser: 7, email: 'person@example.com', username: 'person' };
    const orders = {
        owned: { customerId: 7, username: 'another-person', createdAt: '2026-03-02' },
        other: { customerId: 8, customerEmail: 'person@example.com' },
        legacyEmail: { customerEmail: 'PERSON@example.com', createdAt: '2026-03-01' },
        legacyUsername: { username: 'person' },
        empty: null
    };

    assert.equal(isOrderOwnedByCustomer(orders.owned, customer), true);
    assert.equal(isOrderOwnedByCustomer(orders.other, customer), false);
    assert.deepEqual(
        getOrdersForCustomer(orders, customer).map((order) => order.orderId),
        ['owned', 'legacyEmail', 'legacyUsername']
    );
    assert.deepEqual(getOrdersForCustomer(null, customer), []);
});

test('user serialization never exposes the stored password', () => {
    assert.deepEqual(
        serializeUser({ idUser: 1, userName: 'customer', password: 'secret' }),
        { idUser: 1, userName: 'customer' }
    );
});

test('location freshness rejects stale, future, and invalid timestamps', () => {
    const now = Date.parse('2026-06-01T12:00:00.000Z');
    assert.equal(isLocationFresh('2026-06-01T11:55:00.000Z', now), true);
    assert.equal(isLocationFresh('2026-06-01T11:40:00.000Z', now), false);
    assert.equal(isLocationFresh('2026-06-01T12:01:00.000Z', now), false);
    assert.equal(isLocationFresh('not-a-date', now), false);
});

test('route options sort by duration and mark the quickest route as recommended', () => {
    const routes = [
        { sections: [{ summary: { length: 4200, duration: 900 } }] },
        { sections: [{ summary: { length: 5000, duration: 600 } }] }
    ];

    assert.deepEqual(
        buildRouteOptions(routes, Date.parse('2026-06-01T12:00:00.000Z')).map((route) => ({
            id: route.id,
            durationSeconds: route.durationSeconds,
            recommended: route.recommended
        })),
        [
            { id: 2, durationSeconds: 600, recommended: true },
            { id: 1, durationSeconds: 900, recommended: false }
        ]
    );
});
