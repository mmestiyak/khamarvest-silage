// Tailwind is compiled once into css/site.css (npm run build:css) instead of
// being generated in the browser by the 300 KB cdn.tailwindcss.com script.
// Every file that contains class names must be listed here, including the
// generator templates in scripts/ and the JS that toggles classes at runtime.
/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './src/**/*.{astro,html,js,mjs}',
    './scripts/**/*.mjs',
    './public/js/**/*.js',
  ],
  theme: {
    extend: {
      // Mirrors the inline tailwind.config the homepage used with the CDN build.
      // Homepage photo marquee (src/components/PhotoMarquee.astro): the track holds the list twice.
      keyframes: { marquee: { from: { transform: 'translateX(0)' }, to: { transform: 'translateX(-50%)' } } },
      animation: { marquee: 'marquee 60s linear infinite' },
      fontFamily: {
        hind: ['"Plus Jakarta Sans"', '"Noto Serif Bengali"', 'serif'],
        noto: ['"Plus Jakarta Sans"', '"Noto Serif Bengali"', 'serif'],
        sys: ['-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'Oxygen-Sans', 'Ubuntu', 'Cantarell', '"Helvetica Neue"', 'sans-serif'],
      },
    },
  },
};
