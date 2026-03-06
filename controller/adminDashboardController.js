// controller/adminDashboardController.js
import Booking from "../Model/ticketbookingSchema.js";
import Event from "../Model/addEventSchema.js";
import Cart from "../Model/cartSchema.js";

export const getDashboardStats = async (req, res) => {
  try {
    const allBookings = await Booking.find().sort({ createdAt: -1 });
    const allEvents = await Event.find();
    const allCarts = await Cart.find();

    // 1. DASHBOARD CARDS CALCULATION
    let totalRevenue = 0;
    let ticketsSold = 0;
    let todaysSale = 0;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    allBookings.forEach((b) => {
      totalRevenue += b.totalAmount || 0;
      const qty = (b.adults || 0) + (b.children || 0);
      ticketsSold += qty;

      if (new Date(b.createdAt) >= today) {
        todaysSale += qty;
      }
    });

    let ticketsLeft = 0;
    allEvents.forEach((e) => {
      e.seatingCategories.forEach((cat) => {
        ticketsLeft += cat.ticketsAvailable || 0;
      });
    });

    let ticketsInCart = 0;
    allCarts.forEach((c) => {
      c.tickets.forEach((t) => {
        ticketsInCart += (t.adults || 0) + (t.children || 0);
      });
    });

    // 2. MONTHLY TICKETS SOLD (For Dashboard)
    const monthlyData = Array.from({ length: 12 }, (_, i) => ({
      month: new Date(0, i).toLocaleString("en-US", { month: "short" }),
      sold: 0,
    }));

    // 3. MONTHLY REVENUE (For Track Sales Line Chart)
    const salesOverTime = Array.from({ length: 12 }, (_, i) => ({
      name: new Date(0, i).toLocaleString("en-US", { month: "short" }),
      value: 0,
    }));

    allBookings.forEach((b) => {
      const monthIndex = new Date(b.createdAt).getMonth();
      const qty = (b.adults || 0) + (b.children || 0);

      monthlyData[monthIndex].sold += qty; // Tickets sold
      salesOverTime[monthIndex].value += b.totalAmount || 0; // Revenue
    });

    // 4. RECENT TICKETS (Last 5 bookings)
    const recentTickets = allBookings.slice(0, 5).map((b) => {
      const date = new Date(b.createdAt);
      const formattedDate =
        date.toLocaleDateString("en-US", { month: "short", day: "2-digit" }) +
        ", " +
        date.toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        });

      return {
        id: b._id.toString(),
        assignee: b.userEmail.split("@")[0],
        subject: b.eventName,
        status: b.paymentStatus || "Completed",
        lastUpdate: formattedDate,
        ticketId: "PKT-" + b._id.toString().substring(18, 24).toUpperCase(),
      };
    });

    // 5. TRACK SALES: TOP 5 EVENTS (Bar Chart)
    const eventSalesMap = {};
    allBookings.forEach((b) => {
      if (!eventSalesMap[b.eventName]) {
        eventSalesMap[b.eventName] = 0;
      }
      eventSalesMap[b.eventName] += (b.adults || 0) + (b.children || 0);
    });

    const top5Events = Object.keys(eventSalesMap)
      .map((name) => ({ name, value: eventSalesMap[name] }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    // 6. TRACK SALES: SEAT TYPE DISTRIBUTION (Pie Chart)
    const seatTypeMap = {};
    let totalPieTickets = 0;
    allBookings.forEach((b) => {
      const type = b.seatType || "Other";
      if (!seatTypeMap[type]) seatTypeMap[type] = 0;
      const qty = (b.adults || 0) + (b.children || 0);
      seatTypeMap[type] += qty;
      totalPieTickets += qty;
    });

    const colors = ["#3b82f6", "#fbbf24", "#f87171", "#34d399", "#a78bfa"];
    const ticketsBySeatType = Object.keys(seatTypeMap).map((name, index) => ({
      name,
      value: seatTypeMap[name],
      percentage: totalPieTickets
        ? (seatTypeMap[name] / totalPieTickets) * 100
        : 0,
      color: colors[index % colors.length],
    }));

    res.status(200).json({
      success: true,
      data: {
        cards: {
          ticketsSold,
          totalRevenue,
          todaysSale,
          ticketsLeft,
          activeEvents: allEvents.length,
        },
        chartData: { ticketsSold, ticketsLeft, ticketsInCart },
        monthlySales: monthlyData.slice(0, new Date().getMonth() + 2),
        recentTickets: recentTickets,
        trackSales: {
          salesOverTime,
          top5Events,
          ticketsBySeatType,
        },
      },
    });
  } catch (error) {
    console.error("Dashboard Stats Error:", error);
    res.status(500).json({ success: false, message: "Server Error" });
  }
};
