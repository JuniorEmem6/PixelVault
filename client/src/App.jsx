import React, { useState, useRef } from "react";

const App = () => {
  // State management
  const [activeTab, setActiveTab] = useState("encode");
  const [image, setImage] = useState(null);
  const [message, setMessage] = useState("");
  const [password, setPassword] = useState("");
  const [resultImage, setResultImage] = useState(null);
  const [decodedMessage, setDecodedMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState("");

  // Refs
  const fileInputRef = useRef(null);
  const resultImageRef = useRef(null);

  const dataURLtoFile = (dataurl, filename) => {
    const arr = dataurl.split(",");
    const mime = arr[0].match(/:(.*?);/)[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new File([u8arr], filename, { type: mime });
  };

  // Handle image upload (keeps base64 for preview + file for upload)
  const handleImageUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 10 * 1024 * 1024) {
        setStatus("File too large. Max size is 10MB.");
        return;
      }

      const reader = new FileReader();
      reader.onload = (event) => {
        setImage({
          file: file,
          preview: event.target.result,
        });
        setStatus("Image uploaded successfully");
      };
      reader.readAsDataURL(file);
    }
  };

  // Reusable server request using FormData
  const makeServerRequest = async (endpoint, data) => {
    const baseURL = "http://localhost:5000";
    const formData = new FormData();

    // Always send the image file
    formData.append("image", data.image.file);

    // Optional fields
    if (data.message) formData.append("text", data.message);
    if (data.password) formData.append("password", data.password);

    try {
      const response = await fetch(`${baseURL}${endpoint}`, {
        method: "POST",
        body: formData,
      });

      if (!response.ok) throw new Error(`Server error (${response.status})`);

      // Flask can return JSON (for decode) or image blob (for encode)
      const contentType = response.headers.get("content-type");

      if (contentType.includes("application/json")) {
        return await response.json();
      } else {
        const blob = await response.blob();
        const imgBase64 = URL.createObjectURL(blob);
        return { encoded_image: imgBase64 };
      }
    } catch (error) {
      throw new Error(error.message || "Connection error");
    }
  };

  // Encode message into image
  const handleEncode = async () => {
    if (!image?.file || !message || !password) {
      setStatus("Please provide image, message, and password.");
      return;
    }

    setLoading(true);
    setStatus("Encoding message...");

    try {
      const result = await makeServerRequest("/embed", {
        image,
        message,
        password,
      });

      if (result.encoded_image) {
        setResultImage(result.encoded_image);
        setStatus("✅ Message encoded successfully!");
      } else {
        throw new Error("Unexpected response format.");
      }
    } catch (error) {
      setStatus(`Encoding failed: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  // Decode message from image
  const handleDecode = async () => {
    if (!image?.file || !password) {
      setStatus("Please provide image and password.");
      return;
    }

    setLoading(true);
    setStatus("Decoding message...");

    try {
      const result = await makeServerRequest("/extract", {
        image,
        password,
      });

      if (result.text) {
        setDecodedMessage(result.text);
        setStatus("✅ Message decoded successfully!");
      } else {
        throw new Error("No message found or wrong password.");
      }
    } catch (error) {
      setDecodedMessage("");
      setStatus(`Decoding failed: ${error.message}`);
    } finally {
      setLoading(false);
    }
  };
  // Download result image
  const handleDownload = () => {
    if (resultImageRef.current) {
      const link = document.createElement("a");
      link.download = "encoded-image.png";
      link.href = resultImageRef.current.src;
      link.click();
    }
  };

  // Reset form
  const handleReset = () => {
    setImage(null);
    setMessage("");
    setPassword("");
    setResultImage(null);
    setDecodedMessage("");
    setStatus("");
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  return (
    <div className="min-h-screen bg-linear-to-br from-blue-50 to-indigo-100 py-8 px-4">
      <div className="max-w-4xl mx-auto">
        {/* Header */}
        <header className="text-center mb-12">
          <h1 className="text-4xl font-bold text-gray-800 mb-4">
            Secure Image Messenger
          </h1>
          <p className="text-lg text-gray-600 max-w-2xl mx-auto">
            Hide secret messages inside images with password protection. Encode
            and decode messages securely.
          </p>
        </header>

        {/* Main Content */}
        <div className="bg-white rounded-2xl shadow-xl overflow-hidden">
          {/* Tabs */}
          <div className="flex border-b">
            <button
              className={`flex-1 py-4 font-semibold text-lg transition-colors ${
                activeTab === "encode"
                  ? "bg-blue-500 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
              onClick={() => setActiveTab("encode")}
            >
              Encode Message
            </button>
            <button
              className={`flex-1 py-4 font-semibold text-lg transition-colors ${
                activeTab === "decode"
                  ? "bg-blue-500 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
              onClick={() => setActiveTab("decode")}
            >
              Decode Message
            </button>
          </div>

          <div className="p-6">
            {/* Status Message */}
            {status && (
              <div
                className={`mb-6 p-4 rounded-lg ${
                  status.includes("successfully")
                    ? "bg-green-100 text-green-800 border border-green-200"
                    : status.includes("Error") || status.includes("failed")
                    ? "bg-red-100 text-red-800 border border-red-200"
                    : "bg-blue-100 text-blue-800 border border-blue-200"
                }`}
              >
                {status}
              </div>
            )}

            {/* Image Upload Section */}
            <div className="mb-6">
              <label className="block text-gray-700 font-medium mb-2">
                Select Image
              </label>
              <div className="border-2 border-dashed border-gray-300 rounded-lg p-6 text-center hover:border-blue-400 transition-colors">
                {image ? (
                  <div className="flex flex-col items-center">
                    <img
                      src={image}
                      alt="Selected"
                      className="max-h-64 max-w-full rounded-lg shadow-md mb-4"
                    />
                    <button
                      onClick={() => setImage(null)}
                      className="text-red-500 hover:text-red-700 font-medium"
                    >
                      Remove Image
                    </button>
                  </div>
                ) : (
                  <div>
                    <svg
                      className="mx-auto h-12 w-12 text-gray-400"
                      stroke="currentColor"
                      fill="none"
                      viewBox="0 0 48 48"
                    >
                      <path
                        d="M28 8H12a4 4 0 00-4 4v20m32-12v8m0 0v8a4 4 0 01-4 4H12a4 4 0 01-4-4v-4m32-4l-3.172-3.172a4 4 0 00-5.656 0L28 28M8 32l9.172-9.172a4 4 0 015.656 0L28 28m0 0l4 4m4-24h8m-4-4v8m-12 4h.02"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <div className="mt-4">
                      <label htmlFor="file-upload" className="cursor-pointer">
                        <span className="bg-blue-500 text-white px-4 py-2 rounded-lg font-medium hover:bg-blue-600 transition-colors">
                          Upload an Image
                        </span>
                        <input
                          id="file-upload"
                          name="file-upload"
                          type="file"
                          className="sr-only"
                          accept="image/*"
                          onChange={handleImageUpload}
                          ref={fileInputRef}
                        />
                      </label>
                      <p className="mt-2 text-sm text-gray-500">
                        PNG, JPG, GIF up to 10MB
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Encode Tab Content */}
            {activeTab === "encode" && (
              <div>
                <div className="mb-6">
                  <label
                    htmlFor="message"
                    className="block text-gray-700 font-medium mb-2"
                  >
                    Secret Message
                  </label>
                  <textarea
                    id="message"
                    rows="4"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    placeholder="Enter your secret message here..."
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </div>

                <div className="mb-6">
                  <label
                    htmlFor="encode-password"
                    className="block text-gray-700 font-medium mb-2"
                  >
                    Password
                  </label>
                  <input
                    id="encode-password"
                    type="password"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    placeholder="Enter a password to protect your message"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap gap-4">
                  <button
                    onClick={handleEncode}
                    disabled={loading || !image || !message || !password}
                    className="bg-blue-500 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-600 transition-colors disabled:bg-blue-300 disabled:cursor-not-allowed flex items-center"
                  >
                    {loading ? (
                      <>
                        <svg
                          className="animate-spin -ml-1 mr-3 h-5 w-5 text-white"
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          ></circle>
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          ></path>
                        </svg>
                        Encoding...
                      </>
                    ) : (
                      "Encode Message"
                    )}
                  </button>
                  <button
                    onClick={handleReset}
                    className="bg-gray-500 text-white px-6 py-3 rounded-lg font-medium hover:bg-gray-600 transition-colors"
                  >
                    Reset
                  </button>
                </div>

                {/* Result Section */}
                {resultImage && (
                  <div className="mt-8 p-6 bg-gray-50 rounded-lg border border-gray-200">
                    <h3 className="text-xl font-semibold text-gray-800 mb-4">
                      Encoded Image
                    </h3>
                    <div className="flex flex-col md:flex-row gap-6 items-center">
                      <img
                        src={resultImage}
                        alt="Encoded"
                        className="max-h-64 rounded-lg shadow-md"
                        ref={resultImageRef}
                      />
                      <div className="flex-1">
                        <p className="text-gray-600 mb-4">
                          Your message has been encoded into the image. Download
                          the image and share it securely.
                        </p>
                        <button
                          onClick={handleDownload}
                          className="bg-green-500 text-white px-6 py-3 rounded-lg font-medium hover:bg-green-600 transition-colors"
                        >
                          Download Encoded Image
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Decode Tab Content */}
            {activeTab === "decode" && (
              <div>
                <div className="mb-6">
                  <label
                    htmlFor="decode-password"
                    className="block text-gray-700 font-medium mb-2"
                  >
                    Password
                  </label>
                  <input
                    id="decode-password"
                    type="password"
                    className="w-full px-4 py-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                    placeholder="Enter the password to decode the message"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </div>

                <div className="flex flex-wrap gap-4">
                  <button
                    onClick={handleDecode}
                    disabled={loading || !image || !password}
                    className="bg-blue-500 text-white px-6 py-3 rounded-lg font-medium hover:bg-blue-600 transition-colors disabled:bg-blue-300 disabled:cursor-not-allowed flex items-center"
                  >
                    {loading ? (
                      <>
                        <svg
                          className="animate-spin -ml-1 mr-3 h-5 w-5 text-white"
                          xmlns="http://www.w3.org/2000/svg"
                          fill="none"
                          viewBox="0 0 24 24"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          ></circle>
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                          ></path>
                        </svg>
                        Decoding...
                      </>
                    ) : (
                      "Decode Message"
                    )}
                  </button>
                  <button
                    onClick={handleReset}
                    className="bg-gray-500 text-white px-6 py-3 rounded-lg font-medium hover:bg-gray-600 transition-colors"
                  >
                    Reset
                  </button>
                </div>

                {/* Decoded Message */}
                {decodedMessage && (
                  <div className="mt-8 p-6 bg-gray-50 rounded-lg border border-gray-200">
                    <h3 className="text-xl font-semibold text-gray-800 mb-4">
                      Decoded Message
                    </h3>
                    <div className="p-4 bg-white rounded-lg border border-gray-300">
                      <p className="text-gray-800 whitespace-pre-wrap">
                        {decodedMessage}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Features Section */}
        <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white p-6 rounded-xl shadow-md text-center">
            <div className="w-12 h-12 bg-blue-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-6 h-6 text-blue-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                ></path>
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-800 mb-2">
              Secure Encryption
            </h3>
            <p className="text-gray-600">
              Your messages are protected with strong password-based encryption.
            </p>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-md text-center">
            <div className="w-12 h-12 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-6 h-6 text-green-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                ></path>
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-800 mb-2">
              Steganography
            </h3>
            <p className="text-gray-600">
              Hide messages inside images without visible changes to the image.
            </p>
          </div>

          <div className="bg-white p-6 rounded-xl shadow-md text-center">
            <div className="w-12 h-12 bg-purple-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-6 h-6 text-purple-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M13 10V3L4 14h7v7l9-11h-7z"
                ></path>
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-gray-800 mb-2">
              Fast Processing
            </h3>
            <p className="text-gray-600">
              Quick encoding and decoding with our optimized algorithms.
            </p>
          </div>
        </div>

        {/* Footer */}
        <footer className="mt-12 text-center text-gray-500 text-sm">
          <p>
            Secure Image Messenger &copy; {new Date().getFullYear()} - All
            rights reserved
          </p>
        </footer>
      </div>
    </div>
  );
};

export default App;
