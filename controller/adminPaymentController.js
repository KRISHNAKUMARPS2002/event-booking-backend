// controller/adminPaymentController.js
import Booking from "../Model/ticketbookingSchema.js";
import HotelBooking from "../Model/hotelbookingSchema.js";
import User from "../Model/userSchema.js";

export const getAllPayments = async (req, res) => {
  try {
    const ticketBookings = await Booking.find().sort({ createdAt: -1 });
    const hotelBookings = await HotelBooking.find().sort({ createdAt: -1 });

    const users = await User.find({}, "email name");
    const userMap = {};
    users.forEach((u) => {
      userMap[u.email] = u.name || u.email.split("@")[0];
    });

    // Format Ticket Bookings
    const formattedTickets = ticketBookings.map((b) => ({
      id:
        b.transactionId ||
        "PKT-" + b._id.toString().substring(18, 24).toUpperCase(),
      name: userMap[b.userEmail] || b.userEmail.split("@")[0],
      email: b.userEmail,
      date: new Date(b.createdAt).toLocaleDateString("en-US", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      payment: b.totalAmount ? b.totalAmount.toFixed(2) : "0.00",
      status:
        b.paymentStatus === "Paid"
          ? "Completed"
          : b.paymentStatus || "Completed",
      method: "Card",
    }));

    // Format Hotel Bookings
    const formattedHotels = hotelBookings.map((b) => ({
      id:
        b.transactionId ||
        "HTL-" + b._id.toString().substring(18, 24).toUpperCase(),
      name: userMap[b.userId] || b.userId.split("@")[0],
      email: b.userId,
      date: new Date(b.createdAt).toLocaleDateString("en-US", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      payment: b.totalAmount ? b.totalAmount.toFixed(2) : "0.00",
      status: "Completed",
      method: "Card",
    }));

    const allPayments = [...formattedTickets, ...formattedHotels].sort(
      (a, b) => new Date(b.date) - new Date(a.date),
    );

    res.status(200).json({ success: true, data: allPayments });
  } catch (error) {
    console.error("Get Payments Error:", error);
    res.status(500).json({ success: false, message: "Server Error" });
  }
};
