// controller/paymentController.js
import stripe from "../config/stripe.js";
import Cart from "../Model/cartSchema.js";
import Booking from "../Model/ticketbookingSchema.js";
import HotelBooking from "../Model/hotelbookingSchema.js";
import Event from "../Model/addEventSchema.js";
import Hotel from "../Model/hotelSchema.js";
import userSchema from "../Model/userSchema.js";
import transporter from "../config/mailConfig.js";
import path from "path";

const CLIENT_URL = process.env.CLIENT_URL || "http://localhost:5173";

// --- HELPER: GET OR CREATE STRIPE CUSTOMER ---
const getOrCreateCustomer = async (userEmail) => {
  const user = await User.findOne({ email: userEmail });
  if (!user) throw new Error("User not found");

  if (user.stripeCustomerId) {
    return user.stripeCustomerId;
  }

  const customer = await stripe.customers.create({
    email: userEmail,
    name: user.username || "User",
  });

  user.stripeCustomerId = customer.id;
  await user.save();
  return customer.id;
};

// --- 1. CREATE STRIPE CHECKOUT SESSION ---
export const createCheckoutSession = async (req, res) => {
  try {
    const { userEmail } = req.body;
    const cart = await Cart.findOne({ userEmail });

    if (!cart || (cart.tickets.length === 0 && cart.hotels.length === 0)) {
      return res.status(400).json({ success: false, message: "Cart is empty" });
    }

    const line_items = [];

    // Format Tickets for Stripe
    cart.tickets.forEach((ticket) => {
      line_items.push({
        price_data: {
          currency: "inr",
          product_data: {
            name: `Event: ${ticket.eventName}`,
            description: `${ticket.seatType} Seat - ${ticket.date} @ ${ticket.time}`,
            images: ticket.image ? [ticket.image] : [],
          },
          unit_amount: ticket.pricePerTicket * 100,
        },
        quantity: ticket.adults + ticket.children,
      });
    });

    // Format Hotels for Stripe
    cart.hotels.forEach((hotel) => {
      line_items.push({
        price_data: {
          currency: "inr",
          product_data: {
            name: `Hotel: ${hotel.name}`,
            description: `Room: ${hotel.roomName} (${hotel.location})`,
            images: hotel.image ? [hotel.image] : [],
          },
          unit_amount: hotel.price * 100,
        },
        quantity: hotel.quantity,
      });
    });

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ["card"],
      line_items,
      mode: "payment",
      success_url: `${CLIENT_URL}/checkout-success?session_id={CHECKOUT_SESSION_ID}&email=${userEmail}`,
      cancel_url: `${CLIENT_URL}/cart`,
      customer_email: userEmail,
    });

    res.json({ success: true, id: session.id, url: session.url });
  } catch (error) {
    console.error("Stripe Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/* ===============================
   2. CONFIRM ORDER (Post-Payment)
================================ */
export const confirmOrder = async (req, res) => {
  try {
    const { userEmail, sessionId } = req.body;

    const cart = await Cart.findOne({ userEmail });
    if (!cart)
      return res
        .status(400)
        .json({ success: false, message: "Cart not found" });

    const ticketBookings = [];
    const hotelBookings = [];

    // --- A. PROCESS TICKETS ---
    for (const ticket of cart.tickets) {
      // 1. Fetch fresh event data to get current inventory
      const event = await Event.findById(ticket.eventId);
      if (!event) continue;

      // 2. Find the specific category
      const category = event.seatingCategories.find(
        (cat) => cat.name === ticket.seatType,
      );
      if (!category) continue;

      const quantityNeeded = ticket.adults + ticket.children;
      let assignedPdfUrls = [];

      // 3. Handle PDF Specific Logic
      if (event.ticketType === "pdf") {
        // Filter available tickets for THIS category
        const availableTickets = category.pdfTickets.filter(
          (t) => t.status === "available",
        );

        if (availableTickets.length < quantityNeeded) {
          throw new Error(
            `Not enough PDF tickets available for ${ticket.seatType}`,
          );
        }

        // Grab the first N available tickets
        const ticketsToAssign = availableTickets.slice(0, quantityNeeded);

        // Mark them as sold and collect URLs
        ticketsToAssign.forEach((t) => {
          t.status = "sold";
          assignedPdfUrls.push(t.url);
        });

        // Update the numeric counter explicitly
        category.ticketsAvailable -= quantityNeeded;
      } else {
        // Online ticket: Just decrement counter
        category.ticketsAvailable -= quantityNeeded;
      }

      // 4. Save Event Changes
      await event.save();

      // 5. Create Booking Record
      const newBooking = new Booking({
        eventId: ticket.eventId,
        eventName: ticket.eventName,
        seatType: ticket.seatType,
        adults: ticket.adults,
        children: ticket.children,
        pricePerTicket: ticket.pricePerTicket,
        totalAmount: ticket.totalPrice,
        userEmail: userEmail,
        ticketType: ticket.ticketType,
        pdfUrls: assignedPdfUrls,
        paymentStatus: "Paid",
        transactionId: sessionId,
      });

      await newBooking.save();
      ticketBookings.push(newBooking);
    }

    // --- B. PROCESS HOTELS ---
    for (const hotel of cart.hotels) {
      const newHotelBooking = new HotelBooking({
        userId: userEmail,
        hotelName: hotel.name,
        location: hotel.location,
        roomType: hotel.roomName,
        checkIn: "TBD",
        checkOut: "TBD",
        pricePerNight: hotel.price,
        totalAmount: hotel.price * hotel.quantity,
        transactionId: sessionId,
      });
      await newHotelBooking.save();
      hotelBookings.push(newHotelBooking);

      await Hotel.updateOne(
        { _id: hotel.hotelId, "roomCategories._id": hotel.roomId },
        { $inc: { "roomCategories.$.roomsAvailable": -1 } },
      );
    }

    // --- C. SEND EMAIL ---
    await sendConfirmationEmail(userEmail, ticketBookings, hotelBookings);

    // --- D. CLEAR CART ---
    await Cart.findOneAndUpdate(
      { userEmail },
      { $set: { tickets: [], hotels: [] } },
    );

    res.json({ success: true, message: "Order confirmed!" });
  } catch (error) {
    console.error("Confirmation Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- 3. GET SAVED CARDS ---
export const getSavedCards = async (req, res) => {
  try {
    const { userEmail } = req.params;
    const customerId = await getOrCreateCustomer(userEmail);

    const paymentMethods = await stripe.paymentMethods.list({
      customer: customerId,
      type: "card",
    });

    res.json({ success: true, data: paymentMethods.data });
  } catch (error) {
    console.error("Get Saved Cards Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- 4. CREATE SETUP INTENT ---
export const createSetupIntent = async (req, res) => {
  try {
    const { userEmail } = req.body;
    const customerId = await getOrCreateCustomer(userEmail);

    const setupIntent = await stripe.setupIntents.create({
      customer: customerId,
      payment_method_types: ["card"],
    });

    res.json({ success: true, clientSecret: setupIntent.client_secret });
  } catch (error) {
    console.error("Setup Intent Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- 5. DELETE CARD ---
export const deleteCard = async (req, res) => {
  try {
    const { paymentMethodId } = req.body;

    if (!paymentMethodId) {
      return res.status(400).json({
        success: false,
        message: "Payment Method ID is required",
      });
    }

    await stripe.paymentMethods.detach(paymentMethodId);
    res.json({ success: true, message: "Card removed successfully" });
  } catch (error) {
    console.error("Delete Card Error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

/* ===============================
   HELPER: SEND EMAIL 
================================ */
const sendConfirmationEmail = async (email, tickets, hotels) => {
  let htmlContent = `
    <div style="font-family: Arial; color: #333;">
      <h1 style="color: #4aa5f4;">Booking Confirmed! ✅</h1>
      <p>Thank you for your purchase. Here are your booking details:</p>
      <hr />
  `;

  const attachments = [];

  if (tickets.length > 0) {
    htmlContent += `<h3>🎟️ Event Tickets</h3>`;
    tickets.forEach((t, index) => {
      htmlContent += `
        <div style="background: #f9fafb; padding: 10px; margin-bottom: 10px; border-radius: 8px;">
          <strong>${t.eventName || "Event"}</strong><br/>
          Seat: ${t.seatType} | Guests: ${t.adults + t.children}<br/>
          Amount: ₹${t.totalAmount}<br/>
          ${
            t.ticketType === "pdf"
              ? "<b>Status: PDF Tickets Attached</b>"
              : "<b>Status: Use App for Entry</b>"
          }
        </div>
      `;

      if (t.ticketType === "pdf" && t.pdfUrls && t.pdfUrls.length > 0) {
        t.pdfUrls.forEach((url, i) => {
          attachments.push({
            filename: `Ticket-${t.seatType}-${index + 1}-${i + 1}.pdf`,
            path: url,
          });
        });
      }
    });
  }

  if (hotels.length > 0) {
    htmlContent += `<h3>🏨 Hotel Bookings</h3>`;
    hotels.forEach((h) => {
      htmlContent += `
        <div style="background: #f9fafb; padding: 10px; margin-bottom: 10px; border-radius: 8px;">
          <strong>${h.hotelName}</strong><br/>
          Room: ${h.roomType}<br/>
          Amount: ₹${h.totalAmount}
        </div>
      `;
    });
  }

  htmlContent += `
    <hr />
    <p>Please show this email at the entry/reception.</p>
    <p>Best Regards,<br/>Event Team</p>
    </div>
  `;

  await transporter.sendMail({
    from: process.env.EMAIL_USER,
    to: email,
    subject: "Booking Confirmation & Tickets",
    html: htmlContent,
    attachments: attachments,
  });
};
