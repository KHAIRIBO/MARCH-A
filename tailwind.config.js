/** @type {import('tailwindcss').Config} */
export default {
  prefix: "tw-",
  corePlugins: { preflight: false },
  content: ["./src/presentation/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        marcha: {
          forest: "#123D2B",
          green: "#218653",
          soft: "#68B984",
          lime: "#B5D96B",
          cream: "#F7F6EF",
          white: "#FFFFFF",
          ink: "#17231D",
          muted: "#5B6B62",
          pale: "#E6EEE7",
        },
      },
      fontFamily: {
        display: ["Rubik", "Nunito Sans", "sans-serif"],
        body: ["Nunito Sans", "sans-serif"],
      },
    },
  },
  plugins: [],
};
