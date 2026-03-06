// controller/cartController.js
import Cart from "../Model/cartSchema.js";

// --- ADD ITEM TO CART ---
export const addToCart = async (req, res) => {
  try {
    const { userEmail, type, itemData } = req.body;

    if (!userEmail || !type || !itemData) {
      return res.status(400).json({
        success: false,
        message: "userEmail, type and itemData are required",
      });
    }

    let cart = await Cart.findOne({ userEmail });

    if (!cart) {
      cart = new Cart({ userEmail, tickets: [], hotels: [] });
    }

    if (type === "ticket") {
      const existingTicketIndex = cart.tickets.findIndex(
        (t) =>
          t.eventId === itemData.eventId &&
          t.seatType === itemData.seatType &&
          t.ticketType === itemData.ticketType &&
          t.adults === itemData.adults &&
          t.children === itemData.children,
      );

      if (existingTicketIndex > -1) {
        cart.tickets[existingTicketIndex].quantity =
          (cart.tickets[existingTicketIndex].quantity || 1) + 1;

        cart.tickets[existingTicketIndex].totalPrice =
          cart.tickets[existingTicketIndex].pricePerTicket *
          (cart.tickets[existingTicketIndex].adults +
            cart.tickets[existingTicketIndex].children) *
          cart.tickets[existingTicketIndex].quantity;
      } else {
        cart.tickets.push({
          ...itemData,
          quantity: 1,
        });
      }
    } else if (type === "hotel") {
      const existingHotelIndex = cart.hotels.findIndex(
        (h) => h.hotelId === itemData.hotelId && h.roomId === itemData.roomId,
      );

      if (existingHotelIndex > -1) {
        cart.hotels[existingHotelIndex].quantity += 1;
      } else {
        cart.hotels.push(itemData);
      }
    } else {
      return res.status(400).json({
        success: false,
        message: "Invalid cart item type",
      });
    }

    await cart.save();

    res.status(200).json({
      success: true,
      message: "Item added to cart",
      cart,
    });
  } catch (error) {
    console.error("Add to cart error:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- GET USER CART ---
export const getUserCart = async (req, res) => {
  try {
    const { email } = req.params;
    const cart = await Cart.findOne({ userEmail: email });

    if (!cart) {
      return res
        .status(200)
        .json({ success: true, cart: { tickets: [], hotels: [] } });
    }

    res.status(200).json({ success: true, cart });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// --- REMOVE ITEM FROM CART ---
export const removeFromCart = async (req, res) => {
  try {
    const { userEmail, type, itemId } = req.body;

    if (type === "ticket") {
      await Cart.findOneAndUpdate(
        { userEmail },
        { $pull: { tickets: { _id: itemId } } },
      );
    } else if (type === "hotel") {
      await Cart.findOneAndUpdate(
        { userEmail },
        { $pull: { hotels: { _id: itemId } } },
      );
    }

    const updatedCart = await Cart.findOne({ userEmail });
    res
      .status(200)
      .json({ success: true, message: "Item removed", cart: updatedCart });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
