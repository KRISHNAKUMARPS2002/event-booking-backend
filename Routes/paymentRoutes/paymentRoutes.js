// Routes/paymentRoutes/paymentRoutes.js
import express from "express";
import {
  createCheckoutSession,
  confirmOrder,
  getSavedCards,
  createSetupIntent,
  deleteCard,
} from "../../controller/paymentController.js";

const router = express.Router();

router.post("/create-checkout-session", createCheckoutSession);
router.post("/confirm-order", confirmOrder);

// Wallet Routes
router.get("/saved-cards/:userEmail", getSavedCards);
router.post("/setup-intent", createSetupIntent);
router.delete("/remove-card", deleteCard);

export default router;
