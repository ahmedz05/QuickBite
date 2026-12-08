# QuickBite — Campus Food Pre-Ordering System

**QuickBite** is a campus food pre-ordering platform designed to connect students and campus food vendors through a convenient digital ordering experience.

Customers can browse vendors, explore menus, place orders from multiple vendors in a single checkout, and track their orders. Vendors receive and manage their own orders, while administrators oversee the platform through a dedicated management dashboard.

QuickBite is an independent software project focused on making campus food ordering more convenient. It is designed around a practical university use case: customers can pre-order from multiple on-campus vendors in one checkout, while vendors manage fulfillment independently and administrators oversee the platform. The current implementation emphasizes practical business rules, authentication, database management, and a modular backend.

## Screenshots

The following screenshots show the customer storefront, checkout flow, and the vendor and administrator dashboards.

| Customer storefront | Successful checkout |
|---|---|
| ![QuickBite customer storefront](docs/screenshots/Customer%20storefront.png) | ![Successful checkout](docs/screenshots/Successful%20checkout.png) |

| Vendor dashboard | Admin dashboard |
|---|---|
| ![Vendor dashboard](docs/screenshots/Vendor%20Dashboard.png) | ![Admin dashboard](docs/screenshots/Admin%20Dashboard.png) |

---

## 1. Main Features

### Customer Experience
- Browse active campus food vendors.
- Explore available menu items.
- Search and browse the food menu.
- Add products to a shopping cart.
- Order from multiple vendors in one checkout.
- Register and log in to a customer account.
- Place guest orders without registering.
- Choose between simulated card, wallet, and cash-at-pickup payment.
- Track orders using an order number and email.
- View personal order history when logged in.
- Manage customer sessions and log out securely.

### Multi-Vendor Ordering
- One checkout can contain products from multiple vendors.
- Each checkout creates one parent order.
- Each participating vendor receives an independent suborder.
- Each vendor has its own fulfillment status.
- Vendors cannot access or modify another vendor's orders.
- The customer can track the progress of each vendor suborder.

### Vendor Dashboard
- Dedicated vendor staff authentication.
- View incoming orders belonging to the authenticated vendor.
- View order details and purchased items.
- Search and filter orders.
- Monitor order statistics.
- Update order fulfillment statuses.
- Refresh order information automatically.

Supported fulfillment workflow:

`Pending → Preparing → Ready for Pickup → Collected`

### Admin Dashboard
- Dedicated administrator authentication.
- Overview of platform statistics.
- View and manage campus vendors.
- Activate or deactivate vendors.
- View menu items across vendors.
- Enable or disable menu item availability.
- View registered customers.
- View all platform orders.
- Inspect parent orders and their vendor suborders.

---

## 2. Technology Stack

| Component | Technology |
|---|---|
| Frontend | HTML5, CSS3, JavaScript |
| Backend | Node.js |
| API Framework | Express.js |
| Database | SQLite |
| Database Driver | better-sqlite3 |
| Authentication | JSON Web Tokens (JWT) |
| Password Hashing | bcryptjs |
| Environment Configuration | dotenv |
| Automated Testing | Node.js Test Runner |
| Version Control | Git and GitHub |

---

## 3. System Architecture

QuickBite uses a client-server architecture.

### Frontend
The frontend provides separate interfaces for customers, vendors, and administrators.

### Backend
The Express.js backend exposes REST API endpoints and handles:
- Authentication and authorization.
- Menu and vendor operations.
- Cart checkout and order creation.
- Payment simulation.
- Vendor-specific order fulfillment.
- Administrative operations.
- Database access and validation.

### Database
SQLite stores the platform's persistent information, including:
- Vendors.
- Staff accounts.
- Customer accounts.
- Administrator accounts.
- Menu items.
- Parent orders.
- Vendor suborders.
- Order items.
- Payment attempts.
- Customer sessions.

### Multi-Vendor Order Structure

A single checkout creates a parent order with multiple vendor suborders.

Example:

```text
Customer Checkout
       |
       |-- Parent Order: QB-EXAMPLE
       |       |
       |       |-- Pizza Corner
       |       |      |-- Pizza
       |       |      |-- Status: Preparing
       |       |
       |       |-- Campus Café
       |              |-- Coffee
       |              |-- Status: Ready for Pickup
       |
       |-- Combined Payment
```

Each vendor independently manages its own suborder, while the customer tracks the overall checkout.

---

## 4. Project Structure

```text
QuickBite/
│
├── backend/
│   ├── config/
│   │   └── database.js
│   │
│   ├── database/
│   │   ├── migrateCustomers.js
│   │   ├── migrateAdmins.js
│   │   ├── migrateStaffTokenVersion.js
│   │   ├── createAdmin.js
│   │   └── checkOrders.js
│   │
│   ├── middleware/
│   │   ├── requireCustomerAuth.js
│   │   ├── optionalCustomerAuth.js
│   │   ├── requireStaffAuth.js
│   │   └── requireAdminAuth.js
│   │
│   ├── routes/
│   │   ├── healthRoutes.js
│   │   ├── vendorRoutes.js
│   │   ├── menuRoutes.js
│   │   ├── orderRoutes.js
│   │   ├── staffRoutes.js
│   │   ├── customerRoutes.js
│   │   └── adminRoutes.js
│   │
│   ├── services/
│   │   ├── orderService.js
│   │   ├── staffService.js
│   │   ├── customerService.js
│   │   └── adminService.js
│   │
│   ├── app.js
│   └── server.js
│
├── frontend/
│   ├── assets/
│   ├── css/
│   │   ├── style.css
│   │   ├── vendor.css
│   │   └── admin.css
│   │
│   ├── js/
│   │   ├── app.js
│   │   ├── vendor.js
│   │   └── admin.js
│   │
│   ├── index.html
│   ├── vendor.html
│   └── admin.html
│
├── package.json
├── package-lock.json
├── .env.example
└── README.md
```

The SQLite database is initialized by the backend. Database migrations run during server startup. The real `.env` file is created locally and is excluded from version control; only placeholder configuration belongs in the repository.

---

## 5. Installation and Setup

### Requirements
- Node.js
- npm
- Git

### Step 1 — Clone the repository

```bash
git clone https://github.com/ahmedz05/QuickBite.git
cd QuickBite
```

### Step 2 — Install dependencies

```bash
npm install
```

### Step 3 — Configure environment variables

Create a `.env` file in the project root.

```env
PORT=3000
JWT_SECRET=your_generated_random_secret
```

Generate a secure JWT secret using:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Replace the placeholder with the generated value.

**Important:** Never commit `.env` or share your JWT secret publicly.

### Step 4 — Initialize the database

The backend initializes the SQLite database and applies the required migrations automatically when the server starts.

No manual database reset is required.

### Step 5 — Provision an administrator account

Administrator accounts are created through the administrative provisioning utility, not public registration.

Configure these temporary variables in the root `.env` file:

```env
QUICKBITE_ADMIN_USERNAME=your_admin_username
QUICKBITE_ADMIN_PASSWORD=your_strong_password
```

The password must contain at least 12 characters.

Run:

```bash
node backend/database/createAdmin.js
```

After successful account creation, remove the temporary administrator password variables from `.env`.

Existing administrator accounts should not be recreated.

Vendor staff accounts must also be provisioned separately. Public customer registration does not grant vendor or administrator privileges.

---

## 6. Running the Application

### Development Mode

```bash
npm run dev
```

### Production Start

```bash
npm start
```

By default, the application runs at:

`http://localhost:3000`

### Application Interfaces

| Interface | URL |
|---|---|
| Customer Storefront | http://localhost:3000/ |
| Vendor Dashboard | http://localhost:3000/vendor.html |
| Admin Dashboard | http://localhost:3000/admin.html |
| API Health Check | http://localhost:3000/api/health |

---

## 7. API Overview

### Customer Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/customers/register` | Customer registration |
| POST | `/api/customers/login` | Customer login |
| POST | `/api/customers/logout` | Customer logout |
| GET | `/api/customers/me` | Retrieve customer profile |
| GET | `/api/customers/me/orders` | Retrieve customer order history |

### Vendor and Menu Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/vendors` | Retrieve available vendors |
| GET | `/api/menu` | Retrieve menu items |
| GET | `/api/menu/:id` | Retrieve a specific menu item |

### Order Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/orders` | Create a checkout |
| POST | `/api/orders/:orderId/payment` | Retry simulated online payment |
| GET | `/api/orders/:orderNumber?email=...` | Track an order |

### Staff Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/staff/login` | Vendor staff login |
| GET | `/api/staff/orders` | Retrieve authenticated vendor orders |
| PATCH | `/api/staff/orders/:vendorOrderId/status` | Update vendor suborder status |

### Admin Endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/admin/login` | Administrator login |
| GET | `/api/admin/overview` | Platform statistics |
| GET | `/api/admin/vendors` | Retrieve vendors |
| PATCH | `/api/admin/vendors/:id/status` | Update vendor status |
| GET | `/api/admin/menu` | Retrieve menu items |
| PATCH | `/api/admin/menu/:id/availability` | Update menu availability |
| GET | `/api/admin/customers` | Retrieve customers |
| GET | `/api/admin/orders` | Retrieve all orders |

Protected endpoints require the appropriate authentication token.

---

## 8. Payment Simulation

QuickBite currently implements simulated payments for academic demonstration.

Supported methods:
- Card
- Wallet
- Cash at Pickup

Card and wallet payments use a simulated payment process. No real payment gateway, bank account, or financial transaction is involved.

The system records payment attempts and their outcomes in the database.

---

## 9. Security and Business Rules

The backend enforces important application rules:

- Passwords are stored as bcrypt hashes.
- JWT authentication separates customers, vendor staff, and administrators.
- Customer sessions support server-side revocation.
- Staff accounts are restricted to their assigned vendor.
- Administrators use a separate authentication system.
- Menu availability and order totals are validated by the backend.
- Invalid order status transitions are rejected.
- Customers cannot access other customers' protected order information.
- Vendors cannot access or update another vendor's suborders.
- Payment retry authorization is checked against order ownership.
- Database transactions are used for critical order operations.

---

## 10. Automated Testing

QuickBite uses the built-in Node.js test runner.

Run the complete test suite:

```bash
npm test
```

The implemented tests cover:
- API health.
- Customer registration and login.
- Customer authorization and order history.
- Authenticated and guest checkout.
- Multi-vendor parent orders and suborders.
- Simulated payment retries.
- Unavailable menu item protection.
- Vendor staff authentication.
- Vendor order isolation.
- Order fulfillment status transitions.
- Customer session revocation.
- Staff token invalidation after password reset.

### Additional Validation

```bash
node --check backend/server.js
node --check backend/app.js
node --check frontend/js/app.js
node --check frontend/js/vendor.js
node --check frontend/js/admin.js
```

---

## 11. Current Project Scope and Limitations

The current version focuses on the core campus food ordering workflow.

- Payments are simulated, not processed by a real gateway.
- No real-money transactions are supported.
- Public customer registration currently supports student accounts; other customer account types require authorized provisioning.
- Vendor staff and administrator accounts are provisioned separately.
- The platform uses SQLite for its current database implementation.

These decisions keep the academic version practical while leaving room for future development.

---

## 12. Future Improvements

Potential future development includes:
- Real payment gateway integration.
- Advanced vendor analytics.
- Customer loyalty and rewards.
- Refund and cancellation workflows.
- Push notifications and real-time order updates.
- Expanded account management.
- Deployment to a production hosting environment.
- Migration to a managed relational database as the platform scales.

---

## 13. Project Information

**Project:** QuickBite — Campus Food Pre-Ordering System
**Repository:** https://github.com/ahmedz05/QuickBite
**Category:** Web Development / Full-Stack Application
**Backend:** Node.js and Express.js
**Database:** SQLite

QuickBite demonstrates a complete multi-role ordering workflow with customer ordering, vendor fulfillment, administrator management, authentication, payment simulation, and persistent database storage.