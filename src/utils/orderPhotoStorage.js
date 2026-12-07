export const getOrderPhotoUploadOptions = (orderId, photoIndex) => ({
    folder: `ghtk/orders/${orderId}`,
    public_id: `package-photo-${photoIndex + 1}`,
    overwrite: false,
    resource_type: 'image'
});
