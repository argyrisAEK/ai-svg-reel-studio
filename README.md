# AI Reel Studio

A browser-based, static web application. No server runtime or build step is required for the Vercel deployment.

## Deploy to Vercel

1. Import this GitHub repository into Vercel.
2. Select **Other** as the framework preset if Vercel asks.
3. Set the project **Root Directory** to the repository root.
4. Leave **Build Command** and **Install Command** empty.
5. Leave **Output Directory** empty so Vercel serves the repository's static files.
6. Deploy.

The app entry point is `index.html`. Keep the `js/`, `styles.css`, and `theme.css` files in their existing relative locations.

## Pollinations API key

Enter the Pollinations API key in the app's settings after opening the deployed site. The current app keeps the key in page memory only; do not put a personal API key in this repository or in `vercel.json`.

## MP4 export

The recommended export uses browser WebCodecs and Mediabunny. Use a current desktop Chromium-based browser for the most reliable export. Mobile playback compatibility must be confirmed by testing an actual exported MP4 on the target devices.
