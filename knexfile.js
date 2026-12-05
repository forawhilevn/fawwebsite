require('dotenv').config();

// mysql2 3.26+ refuses to fetch the server's RSA key over a plain (non-TLS) connection unless allowed.
// The database on Hostinger sits on the same machine (DB_HOST=localhost), so that traffic never leaves
// the server and allowing it is safe; for a remote database use TLS instead (DB_SSL=1).
const DB_LOCAL = ['localhost', '127.0.0.1', '::1'].includes(String(process.env.DB_HOST || 'localhost').trim());

module.exports = {
  development: {
    client: 'better-sqlite3',
    connection: {
      filename: './dev.sqlite3'
    },
    useNullAsDefault: true,
    migrations: {
      directory: './migrations'
    },
    seeds: {
      directory: './seeds'
    }
  },

  production: {
    client: 'mysql2',
    connection: {
      host: process.env.DB_HOST,
      port: process.env.DB_PORT || 3306,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database: process.env.DB_NAME,
      charset: 'utf8mb4',
      allowPublicKeyRetrieval: DB_LOCAL,
      ssl: process.env.DB_SSL === '1' ? { rejectUnauthorized: true } : undefined
    },
    pool: { min: 0, max: 10 },
    migrations: {
      directory: './migrations'
    },
    seeds: {
      directory: './seeds'
    }
  }
};
