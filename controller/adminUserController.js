// controller/adminUserController.js
import User from "../Model/userSchema.js";
import transporter from "../config/mailConfig.js";

// --- GET ALL USERS ---
export const getAllUsers = async (req, res) => {
  try {
    const users = await User.find().sort({ createdAt: -1 });

    // Calculate stats
    const totalUsers = users.length;
    const activeUsers = users.filter(
      (user) => user.status !== "blocked",
    ).length;
    const inactiveUsers = totalUsers - activeUsers;

    res.status(200).json({
      success: true,
      stats: { totalUsers, activeUsers, inactiveUsers },
      data: users.map((user) => ({
        id: user._id,
        name: user.name || "Unknown User",
        email: user.email,
        img: user.profilePicture || "/assets/gowtham.jpg",
        date: new Date(user.createdAt).toLocaleDateString("en-US", {
          month: "short",
          day: "2-digit",
          year: "numeric",
        }),
        status: user.status || "active",
        role: user.role,
      })),
    });
  } catch (error) {
    console.error("Get Users Error:", error);
    res.status(500).json({ success: false, message: "Server Error" });
  }
};

// --- BLOCK/UNBLOCK USER ---
export const toggleUserStatus = async (req, res) => {
  try {
    const { userId } = req.params;
    const user = await User.findById(userId);

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    user.status = user.status === "blocked" ? "active" : "blocked";
    await user.save();

    res.status(200).json({
      success: true,
      message: `User ${user.status === "blocked" ? "blocked" : "unblocked"} successfully`,
      newStatus: user.status,
    });
  } catch (error) {
    console.error("Toggle User Status Error:", error);
    res.status(500).json({ success: false, message: "Server Error" });
  }
};

// --- SEND EMAIL TO USER ---
export const sendEmailToUser = async (req, res) => {
  try {
    const { email, subject, message } = req.body;

    if (!email || !subject || !message) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required fields" });
    }

    await transporter.sendMail({
      from: process.env.EMAIL_USER,
      to: email,
      subject: subject,
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #333;">
          <h2 style="color: #4aa5f4;">Message from Admin</h2>
          <div style="padding: 15px; background-color: #f9f9f9; border-left: 4px solid #4aa5f4; margin-bottom: 20px;">
            ${message.replace(/\n/g, "<br/>")}
          </div>
          <p>Best Regards,<br/>EventHub Admin Team</p>
        </div>
      `,
    });

    res.status(200).json({ success: true, message: "Email sent successfully" });
  } catch (error) {
    console.error("Send Email Error:", error);
    res.status(500).json({ success: false, message: "Failed to send email" });
  }
};
