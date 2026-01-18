# Tech Stack

## Backend

- **Framework**: NestJS 10 with TypeScript
- **ORM**: TypeORM 0.3 with MySQL 8+
- **HTTP Client**: Axios
- **WebSockets**: Socket.io for real-time progress updates
- **Auth**: JWT with Passport
- **Validation**: class-validator, class-transformer

## Frontend

- **Framework**: React 18 with TypeScript
- **UI Library**: Ant Design 5
- **Charts**: ECharts via echarts-for-react
- **State Management**: Zustand
- **Routing**: React Router 6
- **Code Editor**: Monaco Editor
- **HTTP Client**: Axios

## Common Commands

```bash
# Install all dependencies
npm run install:all

# Development (both frontend and backend)
npm run dev

# Backend only (port 3001)
npm run dev:backend

# Frontend only (port 3000)
npm run dev:frontend

# Build
npm run build

# Backend tests
cd backend && npm test

# Frontend tests
cd frontend && npm test

# Database management (from backend/)
npm run db:create    # Create database
npm run db:migrate   # Run migrations
npm run db:seed      # Seed initial data
npm run db:reset     # Reset database
```

## Configuration

- Environment variables in root `.env` file
- Database config: `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE`
- Backend runs on port 3001, frontend on port 3000
- Frontend proxies API requests to backend via `/api` prefix
