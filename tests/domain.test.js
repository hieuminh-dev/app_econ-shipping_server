import test from 'node:test';
import assert from 'node:assert/strict';
import {
    buildRouteOptions,
    getDeliveryEstimate,
    isLocationFresh
} from '../src/services/deliveryEstimateService.js';
import {
    getOrdersForCustomer,
    isOrderOwnedByCustomer
} from '../src/utils/customerOrderAccess.js';
import { serializeUser } from '../src/utils/userSerialization.js';
import { isOrderAssignedToShipper } from '../src/utils/shipperOrderAccess.js';
import { validateCreateOrderInput } from '../src/utils/orderValidation.js';
import { getOrderPhotoUploadOptions } from '../src/utils/orderPhotoStorage.js';
import { getOrderStatusCategory } from '../src/utils/orderStatus.js';
import { uploadCloudinaryImage } from '../src/services/cloudinaryImageService.js';
import { v2 as cloudinary } from 'cloudinary';
import {
    buildShipperRouteOptions,
    getShipperDirections,
    parseMapCoordinates
} from '../src/services/shipperMapService.js';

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

test('shipper assignment accepts numeric IDs stored as numbers or strings', () => {
    assert.equal(isOrderAssignedToShipper({ shipperId: '42' }, 42), true);
    assert.equal(isOrderAssignedToShipper({ shipperId: 7 }, '7'), true);
    assert.equal(isOrderAssignedToShipper({ shipperId: 7 }, 8), false);
    assert.equal(isOrderAssignedToShipper({ shipperId: null }, 0), false);
});

test('order validation rejects missing data and non-positive prices', () => {
    const validOrder = {
        orderName: 'Package',
        price: 25000,
        sender: { name: 'Sender', phone: '0123456789', address: 'Sender address' },
        recipient: { name: 'Receiver', phone: '0987654321', address: 'Receiver address' }
    };

    assert.equal(validateCreateOrderInput(validOrder), null);
    assert.match(validateCreateOrderInput({ ...validOrder, price: 0 }), /positive number/);
    assert.match(
        validateCreateOrderInput({
            ...validOrder,
            sender: { ...validOrder.sender, address: ' ' }
        }),
        /Missing recipient or sender information/
    );
});

test('order photos are stored in an order-specific Cloudinary folder', () => {
    assert.deepEqual(
        getOrderPhotoUploadOptions('order-123', 1),
        {
            folder: 'ghtk/orders/order-123',
            public_id: 'package-photo-2',
            overwrite: false,
            resource_type: 'image'
        }
    );
});

test('Cloudinary image upload signs the order folder and returns its secure URL', async () => {
    const credentials = {
        cloud_name: 'test-cloud',
        api_key: 'test-api-key',
        api_secret: 'test-api-secret'
    };
    let requestUrl;
    let requestBody;

    const secureUrl = await uploadCloudinaryImage({
        buffer: Buffer.from('test-image'),
        mimeType: 'image/jpeg',
        credentials,
        orderId: 'order-123',
        photoIndex: 0,
        fetchImpl: async (url, options) => {
            requestUrl = url;
            requestBody = options.body;
            return {
                ok: true,
                status: 200,
                headers: new Headers(),
                text: async () => JSON.stringify({
                    secure_url: 'https://res.cloudinary.com/test-cloud/image/upload/test.jpg'
                })
            };
        }
    });

    const signedParameters = {
        folder: 'ghtk/orders/order-123',
        public_id: 'package-photo-1',
        overwrite: false,
        timestamp: Number(requestBody.get('timestamp'))
    };
    assert.equal(requestUrl, 'https://api.cloudinary.com/v1_1/test-cloud/image/upload');
    assert.equal(requestBody.get('api_key'), credentials.api_key);
    assert.equal(requestBody.get('overwrite'), 'false');
    assert.equal(
        requestBody.get('signature'),
        cloudinary.utils.api_sign_request(signedParameters, credentials.api_secret)
    );
    assert.equal(requestBody.get('file').type, 'image/jpeg');
    assert.equal(requestBody.get('file').name, 'package-photo-1.jpg');
    assert.equal(secureUrl, 'https://res.cloudinary.com/test-cloud/image/upload/test.jpg');
});

test('Cloudinary upload preserves provider details for forbidden responses', async () => {
    await assert.rejects(
        uploadCloudinaryImage({
            buffer: Buffer.from('test-image'),
            mimeType: 'image/png',
            credentials: {
                cloud_name: 'test-cloud',
                api_key: 'test-api-key',
                api_secret: 'test-api-secret'
            },
            orderId: 'order-403',
            photoIndex: 0,
            fetchImpl: async () => ({
                ok: false,
                status: 403,
                headers: new Headers({ 'x-request-id': 'test-request-id' }),
                text: async () => JSON.stringify({
                    error: { message: 'Upload permission denied', code: 'UPLOAD_FORBIDDEN' }
                })
            })
        }),
        (error) => {
            assert.equal(error.http_code, 403);
            assert.equal(error.message, 'Upload permission denied');
            assert.equal(error.code, 'UPLOAD_FORBIDDEN');
            assert.equal(error.request_id, 'test-request-id');
            return true;
        }
    );
});

test('order status categories recognize Vietnamese and legacy API values', () => {
    assert.equal(getOrderStatusCategory('Chờ xác nhận'), 'pending');
    assert.equal(getOrderStatusCategory('approved'), 'shipping');
    assert.equal(getOrderStatusCategory('Đang giao'), 'shipping');
    assert.equal(getOrderStatusCategory('Đã giao'), 'completed');
    assert.equal(getOrderStatusCategory('Đã huỷ'), 'cancelled');
    assert.equal(getOrderStatusCategory('unknown'), 'unknown');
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
        { sections: [{ summary: { length: 4200, duration: 900 }, polyline: 'slow-route' }] },
        { sections: [{ summary: { length: 5000, duration: 600 }, polyline: 'fast-route' }] },
        { sections: [{ summary: { length: 3000, duration: 300 } }] }
    ];

    assert.deepEqual(
        buildRouteOptions(routes, Date.parse('2026-06-01T12:00:00.000Z')).map((route) => ({
            id: route.id,
            durationSeconds: route.durationSeconds,
            polylines: route.polylines,
            recommended: route.recommended
        })),
        [
            { id: 2, durationSeconds: 600, polylines: ['fast-route'], recommended: true },
            { id: 1, durationSeconds: 900, polylines: ['slow-route'], recommended: false }
        ]
    );
});

test('customer delivery estimates request and return real route polylines', async () => {
    const originalFetch = global.fetch;
    const originalApiKey = process.env.HERE_API_KEY;
    const requestedUrls = [];

    process.env.HERE_API_KEY = 'test-here-key';
    global.fetch = async (input) => {
        const url = new URL(input);
        requestedUrls.push(url);

        if (url.hostname === 'geocode.search.hereapi.com') {
            return {
                ok: true,
                json: async () => ({ items: [{ position: { lat: 10.2, lng: 106.3 } }] })
            };
        }

        return {
            ok: true,
            json: async () => ({
                routes: [{
                    sections: [{
                        summary: { length: 2400, duration: 420 },
                        polyline: 'customer-route'
                    }]
                }]
            })
        };
    };

    try {
        const estimate = await getDeliveryEstimate({
            order: {
                recipient: { address: 'Receiver address' },
                shipperLocation: {
                    latitude: 10.1,
                    longitude: 106.2,
                    updatedAt: '2026-06-01T11:55:00.000Z'
                }
            },
            now: Date.parse('2026-06-01T12:00:00.000Z')
        });

        const routeRequest = requestedUrls.find((url) => url.hostname === 'router.hereapi.com');
        assert.equal(routeRequest.searchParams.get('return'), 'polyline,summary');
        assert.deepEqual(estimate.routes[0].polylines, ['customer-route']);
        assert.equal(estimate.routes[0].recommended, true);
    } finally {
        global.fetch = originalFetch;
        if (originalApiKey === undefined) delete process.env.HERE_API_KEY;
        else process.env.HERE_API_KEY = originalApiKey;
    }
});

test('shipper map coordinates reject invalid ranges and accept zero', () => {
    assert.deepEqual(parseMapCoordinates('0', '0'), { latitude: 0, longitude: 0 });
    assert.throws(() => parseMapCoordinates('', '10'), /Tọa độ không hợp lệ/);
    assert.throws(() => parseMapCoordinates('91', '10'), /Tọa độ không hợp lệ/);
    assert.throws(() => parseMapCoordinates('10', '-181'), /Tọa độ không hợp lệ/);
});

test('shipper map routes retain real polylines and recommend the quickest valid route', () => {
    const routes = buildShipperRouteOptions([
        {
            sections: [{
                summary: { length: 4200, duration: 900 },
                polyline: 'slow-route'
            }]
        },
        {
            sections: [{
                summary: { length: 5000, duration: 600 },
                polyline: 'fast-route'
            }]
        },
        {
            sections: [{
                summary: { length: 0, duration: 0 },
                polyline: 'invalid-route'
            }]
        }
    ]);

    assert.deepEqual(
        routes.map(({ distanceMeters, durationSeconds, polylines, recommended }) => ({
            distanceMeters,
            durationSeconds,
            polylines,
            recommended
        })),
        [
            { distanceMeters: 5000, durationSeconds: 600, polylines: ['fast-route'], recommended: true },
            { distanceMeters: 4200, durationSeconds: 900, polylines: ['slow-route'], recommended: false }
        ]
    );
});

test('shipper directions request HERE routes and never fabricate a route on provider failure', async () => {
    const originalFetch = global.fetch;
    const originalApiKey = process.env.HERE_API_KEY;
    const requestedUrl = {};

    process.env.HERE_API_KEY = 'test-here-key';
    global.fetch = async (input) => {
        requestedUrl.value = new URL(input);
        return {
            ok: true,
            json: async () => ({
                routes: [{
                    sections: [{
                        summary: { length: 2400, duration: 420 },
                        polyline: 'encoded-here-route'
                    }]
                }]
            })
        };
    };

    try {
        const result = await getShipperDirections('10.1', '106.2', '10.2', '106.3');
        assert.equal(requestedUrl.value.hostname, 'router.hereapi.com');
        assert.equal(requestedUrl.value.searchParams.get('origin'), '10.1,106.2');
        assert.equal(requestedUrl.value.searchParams.get('destination'), '10.2,106.3');
        assert.equal(result.routes[0].polylines[0], 'encoded-here-route');
        assert.equal(result.routes[0].recommended, true);

        global.fetch = async () => ({
            ok: true,
            json: async () => ({ routes: [] })
        });
        await assert.rejects(
            getShipperDirections('10.1', '106.2', '10.2', '106.3'),
            { code: 'ROUTE_NOT_FOUND' }
        );
    } finally {
        global.fetch = originalFetch;
        if (originalApiKey === undefined) delete process.env.HERE_API_KEY;
        else process.env.HERE_API_KEY = originalApiKey;
    }
});
