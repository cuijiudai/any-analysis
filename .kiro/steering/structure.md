# Project Structure

```
├── backend/                    # NestJS backend
│   ├── src/
│   │   ├── main.ts            # Application entry point
│   │   ├── app.module.ts      # Root module
│   │   ├── config/            # Database and app configuration
│   │   ├── entities/          # TypeORM entities
│   │   ├── modules/           # Feature modules
│   │   │   ├── auth/          # JWT authentication
│   │   │   ├── data-session/  # Session management
│   │   │   ├── data-fetch/    # API fetching logic
│   │   │   ├── data-analysis/ # Charts and analytics
│   │   │   ├── field-annotation/ # Field metadata
│   │   │   └── market/        # Data marketplace
│   │   ├── common/            # Shared utilities
│   │   │   ├── database-utils/  # Dynamic table operations
│   │   │   ├── field-processor/ # Field type processing
│   │   │   ├── http-client/     # HTTP request handling
│   │   │   └── utils/           # Curl parser, schema analysis
│   │   ├── migrations/        # TypeORM migrations
│   │   └── seeds/             # Database seeders
│   ├── scripts/               # Database management scripts
│   └── migrations/            # SQL migration files
│
├── frontend/                  # React frontend
│   ├── src/
│   │   ├── App.tsx           # Root component with routing
│   │   ├── index.tsx         # Entry point
│   │   ├── pages/            # Page components
│   │   ├── components/       # Reusable components
│   │   │   ├── common/       # Shared UI components
│   │   │   ├── data-fetch/   # Fetch configuration UI
│   │   │   ├── data-analysis/ # Charts and tables
│   │   │   ├── field-annotation/ # Field labeling UI
│   │   │   └── workflow/     # Step wizard
│   │   ├── services/         # API client (api.ts)
│   │   ├── contexts/         # React contexts (AuthContext)
│   │   └── types/            # TypeScript interfaces
│   └── public/               # Static assets
│
└── .kiro/                    # Kiro configuration
    └── steering/             # AI assistant guidelines
```

## Module Conventions

### Backend

- Each module has: `*.module.ts`, `*.service.ts`, `*.controller.ts`, `dto/` folder
- DTOs use class-validator decorators
- Services inject repositories via `@InjectRepository`
- Controllers use guards (`@UseGuards(JwtAuthGuard)`)
- API responses follow `{ success: boolean, data: any, message?: string }` format

### Frontend

- Components are functional with TypeScript interfaces for props
- API calls go through `services/api.ts` axios instance
- Types defined in `types/index.ts`
- Each component folder has an `index.ts` barrel export
