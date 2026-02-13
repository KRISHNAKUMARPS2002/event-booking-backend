// utils/cloudinary.js
import { v2 as cloudinary } from "cloudinary";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

export const deleteFileFromCloudinary = async (
  fileUrl,
  resourceType = "image",
) => {
  if (!fileUrl) return;

  try {
    const splitUrl = fileUrl.split("/");
    const filename = splitUrl.pop(); // myimage.jpg
    const folder = splitUrl.pop(); // events

    let publicId = `${folder}/${filename.split(".")[0]}`;

    const options = { resource_type: resourceType };
    if (resourceType === "raw") {
      publicId = `${folder}/${filename}`;
    }

    await cloudinary.uploader.destroy(publicId, options);
    console.log(`🗑️ Deleted from Cloudinary: ${publicId}`);
  } catch (error) {
    console.error(`❌ Cloudinary Delete Error for ${fileUrl}:`, error);
  }
};

export default cloudinary;
