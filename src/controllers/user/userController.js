import { db } from '../../config/firebase.js';
import { getOrdersForCustomer } from '../../utils/customerOrderAccess.js';
import { getOrderStatusCategory } from '../../utils/orderStatus.js';

// Lấy thông tin người dùng và thống kê đơn hàng
const getUserInfo = async (req, res) => {
    try {
        const { username, role } = req.user;
        
        // Lấy tất cả đơn hàng
        const ordersRef = db.ref('orders');
        const snapshot = await ordersRef.once('value');
        const orders = snapshot.val();
        
        // Nếu không có đơn hàng nào
        if (!orders) {
            return res.status(200).json({
                username: role === 'customer' ? req.user.username : req.user.email,
                pendingOrders: 0,
                completedOrders: 0,
                totalOrders: 0
            });
        }
        
        // Xử lý dựa trên vai trò người dùng
        if (role === 'customer') {
            const { username } = req.user;
            
            // Lọc đơn hàng của khách hàng
            const customerOrders = getOrdersForCustomer(orders, req.user);
            
            const pendingOrders = customerOrders.filter((order) => {
                const category = getOrderStatusCategory(order.status);
                return category === 'pending' || category === 'shipping';
            }).length;
            const completedOrders = customerOrders.filter(
                (order) => getOrderStatusCategory(order.status) === 'completed'
            ).length;
            
            return res.status(200).json({
                username,
                pendingOrders,
                completedOrders,
                totalOrders: customerOrders.length
            });
        } else if (role === 'shipper') {
            const { idUser } = req.user;
            
            // Lọc đơn hàng của shipper
            const shipperOrders = Object.values(orders).filter(order => 
                Number(order.shipperId) === Number(idUser)
            );
            
            // Đếm số đơn hàng theo trạng thái
            const deliveringOrders = shipperOrders.filter(
                (order) => getOrderStatusCategory(order.status) === 'shipping'
            ).length;
            const completedOrders = shipperOrders.filter(
                (order) => getOrderStatusCategory(order.status) === 'completed'
            ).length;
            
            return res.status(200).json({
                username: req.user.username,
                deliveringOrders,
                completedOrders,
                totalOrders: shipperOrders.length
            });
        } else {
            return res.status(403).json({
                error: 'Vai trò không hợp lệ'
            });
        }
    } catch (error) {
        console.error('Error getting user info:', error);
        res.status(500).json({
            error: error.message || 'Không thể lấy thông tin người dùng'
        });
    }
};

export { getUserInfo };