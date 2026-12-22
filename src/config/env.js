import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

function list(value) {
  return (value || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

export const env = {
  isProd,
  port: Number(process.env.PORT) || 10000,
  mongoUri: process.env.MONGODB_URI || '',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '8h',
  corsOrigins: list(process.env.CORS_ORIGINS),
  siteUrl: (process.env.SITE_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    folder: process.env.CLOUDINARY_FOLDER || 'lasarre-immo',
  },
  brevo: {
    apiKey: process.env.BREVO_API_KEY || '',
    senderEmail: process.env.BREVO_SENDER_EMAIL || '',
    senderName: process.env.BREVO_SENDER_NAME || 'Lasarre Immo',
  },
  buyerTokenExpiresIn: process.env.BUYER_TOKEN_EXPIRES_IN || '30d',
  superAdmin: {
    email: (process.env.SUPERADMIN_EMAIL || '').trim().toLowerCase(),
    password: process.env.SUPERADMIN_PASSWORD || '',
    name: process.env.SUPERADMIN_NAME || 'Direction Lasarre Immo',
  },
};

export function assertEnv() {
  const problems = [];
  if (!env.mongoUri) problems.push('MONGODB_URI manquant');
  if (!env.jwtSecret || env.jwtSecret.length < 32) problems.push('JWT_SECRET manquant ou trop court (32 caractères minimum)');
  if (problems.length) {
    const msg = `Configuration incomplète : ${problems.join(' ; ')}`;
    if (isProd) {
      console.error(msg);
      process.exit(1);
    } else {
      console.warn(msg);
    }
  }
}

export const cloudinaryReady = () =>
  Boolean(env.cloudinary.cloudName && env.cloudinary.apiKey && env.cloudinary.apiSecret);
