import {
    geocodeShipperAddress,
    reverseGeocodeShipperLocation
} from '../../services/shipperMapService.js';

const sendLocationError = (res, error) => {
    console.error('Customer address lookup failed:', error.code || error.message);
    return res.status(error.statusCode || 502).json({
        error: error.message || 'Không thể xử lý địa chỉ'
    });
};

const geocodeCustomerAddress = async (req, res) => {
    try {
        return res.status(200).json(await geocodeShipperAddress(req.query.address));
    } catch (error) {
        return sendLocationError(res, error);
    }
};

const reverseGeocodeCustomerLocation = async (req, res) => {
    try {
        return res.status(200).json(
            await reverseGeocodeShipperLocation(req.query.lat, req.query.long)
        );
    } catch (error) {
        return sendLocationError(res, error);
    }
};

export { geocodeCustomerAddress, reverseGeocodeCustomerLocation };
