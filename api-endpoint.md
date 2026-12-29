# CRM 2.0 API

The routes below use the default origin `http://127.0.0.1:3000`. Set `PORT` to change it. Each path includes `/api`. Use HTTPS outside a local test environment.

## Requests and responses

- Send JSON with `Content-Type: application/json`. The body limit is 1 MB. Images use HTTP or HTTPS URLs. No multipart uploads or pagination parameters are registered.
- Login sets an HTTP-only, secure cookie named `user_token` or `super_admin_token`. Send that cookie over HTTPS or use `Authorization: Bearer <JWT>`. Sessions last one day. Logout and password changes revoke existing sessions for the account.
- User routes require an active, verified organization account, an active organization and an active branch when assigned. Each listed permission is required. Role names alone do not grant access.
- A typical success is `{"success":true,"message":"Client created successfully.","data":{}}`. Lists usually return arrays. Some actions omit data, login may return `admin`, and reset verification returns `reset_token`.
- A typical error is `{"success":false,"message":"Invalid branch ID."}`. Expect 200 for success, 201 for creation, 400 for invalid input, 401 for missing or expired credentials, 403 for denied access, 404 for missing records, 409 for conflicts, 413 for oversized bodies, 429 for rate limits and 500 for server errors.
- The API allows 300 requests per 15 minutes per IP. Each login limiter counts 15 failed requests per 15 minutes. OTP send and verify limits are 3 and 5 per 10 minutes respectively. Codes and reset tokens expire after 10 minutes.
- The legacy input `password_hash` accepts a new password over HTTPS. The server hashes it. User passwords need at least eight characters, an uppercase letter, a digit and a special character, within 72 bytes. Super admin passwords use 8–64 characters with uppercase, lowercase, a digit and one of `@$!%*?&#`.
- Itineraries store reusable routes and package prices. Dates and guest counts come from each query. Hotel and vehicle rates are managed independently.
- Payment requests require a fresh UUID in the JSON field `idempotency_key`. Reuse that key with the same quary and payment details for a retry. Conflicting amounts, methods, notes or directions return 409. The header alone is insufficient. Use `partial` for a remaining balance, `paid` or `completed` to settle and `refunded` for a debit.
- A first credit queues an invoice and an itinerary when available. Missing itinerary details can produce a later follow-up. Later credits queue an invoice only. Refunds do not create invoices.

## Signed images

Set the four backend Cloudinary variables in `.env.example` in the server environment. Use a **signed** upload preset that permits JPEG, PNG and WebP up to 5 MiB, with no folder or public ID override. Disable the former unsigned CRM preset in Cloudinary. The server needs permission to read upload presets and resources and to destroy images. The browser needs only the existing CRM API base URL.

1. POST JSON to `/api/images/signature` with `purpose` set to `destinations`, `hotels`, `transports` or `itineraries`. Include the target UUID as `record_id` for edits only. The route checks the corresponding create or update permission. The limit is 40 requests per user per 10 minutes.
2. Take `cloud_name` from the response data. POST all remaining data fields and the file as multipart form data directly to `https://api.cloudinary.com/v1_1/{cloud_name}/image/upload`.
3. Use each returned `secure_url` in `cover_image_link` or the ordered `images_link` array. For each new URL include one entry in `image_uploads` containing Cloudinary's response `public_id`, numeric `version` and response `signature`. Submit within one hour. The example URLs below stand for verified assets. New URLs require proofs, with up to 21 new images per save.
4. Omit unchanged fields. Send an empty gallery array to clear it or a null itinerary cover to remove it. Existing URLs can be retained without proofs. The server queues unreferenced replacements and abandoned uploads for cleanup.

## Using the Postman files

Import both files from `postman/` and select **CRM 2.0 — Local Development**. Use a disposable database and a mail sink. The collection changes account credentials, records payments and deactivates test records. Start with fresh fixtures for each full run.

Set `base_url`, `admin_email`, `admin_password`, `user_email`, `user_password`, `new_password` and `role_id` locally. Use a verified organization user with the permissions below and an assignable role ID. The separate organization created by the super admin is used for administration tests. There is no permission provisioning API.

Run folders in order. Login scripts capture the cookies for bearer authentication. In a manual run, pause after each code request and fill `employee_otp`, `user_otp` and `admin_otp` from the test mailbox before verification. The local test harness supplied these in memory. Keep credentials out of shared exports. Examples use Postman variables.

## Health

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/health` | GET | Public | — | — | — | Check uptime and server time |

## Super admin authentication

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/admin/me` | GET | Super admin | — | — | — | Current administrator ID, email and type |
| `/api/admin/login` | POST | Public | — | — | `password`: string (required)<br>`email`: email string (required) | Sign in and set the super admin cookie |
| `/api/admin/logout` | POST | Super admin | — | — | — | Revoke administrator sessions and clear cookie |
| `/api/admin/update/profile` | PATCH | Super admin | — | — | `email`: email string (required)<br>`password`: string (required) | Confirm the password and set the email |
| `/api/admin/otp/password` | PATCH | Super admin | — | — | `old_password`: string (required)<br>`new_password`: string (required) | Change the current password and revoke sessions |
| `/api/admin/password-reset/send-otp` | POST | Public | — | — | `email`: email string (required) | Send a reset code if the account exists |
| `/api/admin/password-reset/verify-otp` | POST | Public | — | — | `email`: email string (required)<br>`otp`: six-digit string (required) | Exchange a code for a reset token |
| `/api/admin/password-reset` | PATCH | Public | — | — | `reset_token`: string (required)<br>`password`: string (required) | Reset super admin password |

## Organization administration

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/admin/organization/create` | POST | Super admin | — | — | `name`: string (required)<br>`legal_name`: string (optional)<br>`email`: email string (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`website`: string (optional)<br>`gstin`: string (optional)<br>`pan`: string (optional)<br>`currency`: 3-letter string (optional)<br>`timezone`: string (optional) | Create organization |
| `/api/admin/organization/all` | GET | Super admin | — | — | — | Get all organizations |
| `/api/admin/organization/update/profile/:id` | PATCH | Super admin | `id`: UUID (required) | — | — | Apply a pending request by request ID |
| `/api/admin/organization/update/status/:id` | PATCH | Super admin | `id`: UUID (required) | — | `status`: active / inactive / suspended (required) | Update organization status |
| `/api/admin/organization/update/all` | GET | Super admin | — | — | — | List organization update requests |

**POST `/api/admin/organization/create`**

```json
{
  "name": "QA Tours {{$guid}}"
}
```

## Organization administrators

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/admin/user/create/:id` | POST | Super admin | `id`: UUID (required) | — | `name`: string (required)<br>`email`: email string (required)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`password_hash`: string (required)<br>`designation`: string (optional) | Create an administrator for the organization ID |

## Users and authentication

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/user/login` | POST | Public | — | — | `email`: email string (required)<br>`password`: string (required) | Sign in with a verified email |
| `/api/user/logout` | GET | User | — | — | — | Revoke user sessions and clear cookie |
| `/api/user/update/profile` | PATCH | User | — | — | `password`: string (required)<br>`name`: string (optional)<br>`password_hash`: string (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`designation`: string (optional) | Confirm password and change at least one other field |
| `/api/user/update/email` | PATCH | User | — | — | `new_email`: email string (required)<br>`password`: string (required) | Change address and require verification |
| `/api/user/otp/sent` | POST | Public | — | — | `email`: email string (required)<br>`type`: verify / reset (required) | Send a verification or reset code |
| `/api/user/otp/verify` | PATCH | Public | — | — | `otp`: six-digit string (required)<br>`email`: email string (required)<br>`type`: verify / reset (required) | Verify a code and return a reset token for reset only |
| `/api/user/reset/password` | PATCH | Public | — | — | `reset_token`: string (required)<br>`password`: string (required) | Reset user password |
| `/api/user/role-options` | GET | users.create or users.update | — | — | — | Assignable roles |
| `/api/user/permissions` | GET | roles.read, roles.create or roles.update | — | — | — | Fixed permission catalog |
| `/api/user/roles` | GET | roles.read | — | — | — | Shared and organization roles |
| `/api/user/roles` | POST | roles.create | — | — | `name`, `permissions` (UUID array) | Create custom role |
| `/api/user/roles/:id` | PATCH | roles.update | role ID | — | `name`, `permissions` (UUID array) | Replace custom role grants |
| `/api/user/roles/:id` | DELETE | roles.delete | role ID | — | — | Delete unused custom role |
| `/api/user/role/:id` | PATCH | users.update | user ID | — | `role_id` | Reassign another user |
| `/api/user/me` | GET | User | — | — | — | Get the signed-in user |
| `/api/user/create` | POST | User · users.create | — | — | `branch_id`: UUID (optional)<br>`name`: string (required)<br>`email`: email string (required)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`password_hash`: string (required)<br>`role_id`: UUID (required)<br>`designation`: string (optional) | Create an employee with one role |
| `/api/user/all` | GET | User · users.read | — | — | — | List users |
| `/api/user/update/status/:id` | POST | User · users.update | `id`: UUID (required) | — | `status`: active / inactive / suspended (required) | Change the employee identified by user ID |

**POST `/api/user/create`**

```json
{
  "branch_id": "{{branch_id}}",
  "name": "Sam Example",
  "email": "sam@example.invalid",
  "password_hash": "{{user_password}}",
  "role_id": "{{role_id}}"
}
```

For queries, itineraries, clients, destinations, hotels, hotel vendors, vehicles, transport operators, policies and terms, omit `branch_id` on creation. The server uses the signed-in user’s branch or stores NULL for an organization-wide record.

## Organization profile and requests

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/organization/me` | GET | User | — | — | — | Get the current organization |
| `/api/organization/update/request` | POST | User · organization.update | — | — | `legal_name`: string (optional)<br>`name`: string (optional)<br>`email`: email string (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`website`: string (optional)<br>`gstin`: string (optional)<br>`pan`: string (optional)<br>`currency`: 3-letter string (optional)<br>`timezone`: string (optional) | Submit at least one change for approval |
| `/api/organization/update/request/all` | POST | User · organization.update | — | — | — | List my organization update requests |
| `/api/organization/update/request/cancel/:id` | PATCH | User · organization.update | `id`: UUID (required) | — | `remark`: string (optional) | Cancel a pending request by request ID |

**POST `/api/organization/update/request`**

```json
{
  "name": "Travel Test Group"
}
```

## Branches

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/branch/create` | POST | User · branches.create | — | — | `branch_name`: string (required)<br>`email`: email string (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`address`: string (optional)<br>`city`: string (required)<br>`state`: string (required)<br>`country`: string (optional)<br>`gstin`: string (optional)<br>`is_head_office`: boolean (required) | Create branch |
| `/api/branch/all` | GET | User · branches.read | — | — | — | List branches |
| `/api/branch/me/:id` | GET | User | `id`: UUID (required) | — | — | Get one branch by ID |
| `/api/branch/update/:id` | PATCH | User · branches.update | `id`: UUID (required) | — | `branch_name`: string (optional)<br>`email`: email string (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`address`: string (optional)<br>`city`: string (optional)<br>`state`: string (optional)<br>`country`: string (optional)<br>`gstin`: string (optional)<br>`is_head_office`: boolean (optional) | Update branch data with at least one field |
| `/api/branch/update/status/:id` | PATCH | User · branches.update | `id`: UUID (required) | — | `status`: active / inactive (required) | Update branch status |

**POST `/api/branch/create`**

```json
{
  "branch_name": "Travel Desk",
  "city": "Pune",
  "state": "Maharashtra",
  "country": "India",
  "is_head_office": true
}
```

**PATCH `/api/branch/update/:id`**

```json
{
  "branch_name": "Travel Desk",
  "city": "Pune",
  "state": "Maharashtra",
  "country": "India",
  "is_head_office": true
}
```

## Destinations

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/destination/create` | POST | User · destinations.create | — | — | `title`: string (required)<br>`state`: string (required)<br>`country`: string (optional)<br>`description`: string (required)<br>`cover_image_link`: URL (required)<br>`images_link`: URL[] (optional)<br>`notes`: string (optional) | Create destination |
| `/api/destination/all` | GET | User · destinations.read | — | `branch_id`: UUID (optional)<br>`status`: active / inactive (optional)<br>`search`: string (optional) | — | List destinations |
| `/api/destination/me/:id` | GET | User · destinations.read | `id`: UUID (required) | — | — | Get destination |
| `/api/destination/update/:id` | PATCH | User · destinations.update | `id`: UUID (required) | — | `branch_id`: UUID (optional)<br>`title`: string (optional)<br>`state`: string (optional)<br>`country`: string (optional)<br>`description`: string (optional)<br>`cover_image_link`: URL (optional)<br>`images_link`: URL[] (optional)<br>`notes`: string (optional) | Update destination with at least one field |
| `/api/destination/update/status/:id` | PATCH | User · destinations.update | `id`: UUID (required) | — | `status`: active / inactive (required) | Update destination status |

**POST `/api/destination/create`**

```json
{
  "title": "Pune",
  "state": "Maharashtra",
  "description": "City walk",
  "cover_image_link": "https://example.invalid/view.jpg"
}
```

**PATCH `/api/destination/update/:id`**

```json
{
  "branch_id": "{{branch_id}}",
  "title": "Pune Revised",
  "state": "Maharashtra",
  "description": "City walk",
  "cover_image_link": "https://example.invalid/view.jpg"
}
```

## Hotel vendors

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/hotel-vendor/create` | POST | User · vendors.create | — | — | `name`: string (required)<br>`email`: email string (optional)<br>`phone`: 10-digit string starting 6–9 (required)<br>`address`: string (optional)<br>`notes`: string (optional) | Create hotel vendor |
| `/api/hotel-vendor/all` | GET | User · vendors.read | — | `branch_id`: UUID (optional)<br>`status`: active / inactive (optional) | — | List hotel vendors |
| `/api/hotel-vendor/me/:id` | GET | User · vendors.read | `id`: UUID (required) | — | — | Get hotel vendor |
| `/api/hotel-vendor/update/:id` | PATCH | User · vendors.update | `id`: UUID (required) | — | `branch_id`: UUID (optional)<br>`name`: string (optional)<br>`email`: email string (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`address`: string (optional)<br>`notes`: string (optional) | Update hotel vendor with at least one field |
| `/api/hotel-vendor/update/status/:id` | PATCH | User · vendors.update | `id`: UUID (required) | — | `status`: active / inactive (required)<br>`notes`: string (optional) | Update hotel vendor status |

**POST `/api/hotel-vendor/create`**

```json
{
  "name": "Valley Stays",
  "phone": "9000000001"
}
```

**PATCH `/api/hotel-vendor/update/:id`**

```json
{
  "branch_id": "{{branch_id}}",
  "name": "Valley Stays Revised",
  "phone": "9000000001"
}
```

## Hotels

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/hotel/create` | POST | User · hotels.create | — | — | `destinations`: UUID (required)<br>`vendor`: UUID (required)<br>`name`: string (required)<br>`address`: string up to 500 characters (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`stars`: integer 1–5 (required)<br>`cover_image_link`: URL (required)<br>`images_link`: URL[] (optional)<br>`price_valid_from`: YYYY-MM-DD (required)<br>`price_valid_to`: YYYY-MM-DD (required)<br>`base_price`: integer (optional)<br>`currency`: 3-letter string (optional)<br>`description`: string (optional) | Create hotel |
| `/api/hotel/all` | GET | User · hotels.read | — | — | — | List hotels |
| `/api/hotel/all/destination/:id` | GET | User · hotels.read | `id`: UUID (required) | — | — | List hotels by destination |
| `/api/hotel/all/vendor/:id` | GET | User · hotels.read | `id`: UUID (required) | — | — | List hotels by vendor |
| `/api/hotel/update/:id` | PATCH | User · hotels.update | `id`: UUID (required) | — | `branch_id`: UUID (optional)<br>`destinations`: UUID (required)<br>`vendor`: UUID (required)<br>`name`: string (required)<br>`address`: string up to 500 characters (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`stars`: integer 1–5 (required)<br>`cover_image_link`: URL (required)<br>`images_link`: URL[] (optional)<br>`price_valid_from`: YYYY-MM-DD (required)<br>`price_valid_to`: YYYY-MM-DD (required)<br>`base_price`: integer (required)<br>`currency`: 3-letter string (optional)<br>`description`: string (optional) | Update hotel details using the current price |
| `/api/hotel/update/status/:id` | PATCH | User · hotels.update | `id`: UUID (required) | — | `status`: active / inactive (required) | Update hotel status |
| `/api/hotel/update/price/:id` | PATCH | User · hotels.update | `id`: UUID (required) | — | `base_price`: integer (required)<br>`currency`: 3-letter string (optional)<br>`price_valid_from`: YYYY-MM-DD (required)<br>`price_valid_to`: YYYY-MM-DD (required) | Update the catalog rate |

**POST `/api/hotel/create`**

```json
{
  "name": "Pearl Lodge",
  "destinations": "{{destination_id}}",
  "vendor": "{{hotel_vendor_id}}",
  "stars": 4,
  "cover_image_link": "https://example.invalid/view.jpg",
  "base_price": 1000,
  "price_valid_from": "2034-01-01",
  "price_valid_to": "2036-12-31",
  "currency": "inr"
}
```

**PATCH `/api/hotel/update/:id`**

```json
{
  "branch_id": "{{branch_id}}",
  "name": "Pearl Lodge Revised",
  "destinations": "{{destination_id}}",
  "vendor": "{{hotel_vendor_id}}",
  "stars": 4,
  "cover_image_link": "https://example.invalid/view.jpg",
  "base_price": 1000,
  "price_valid_from": "2034-01-01",
  "price_valid_to": "2036-12-31",
  "currency": "inr"
}
```

## Transport operators

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/transport-operator/create` | POST | User · operators.create | — | — | `name`: string (required)<br>`phone`: 10-digit string starting 6–9 (required)<br>`address`: string (optional)<br>`description`: string (optional) | Create transport operator |
| `/api/transport-operator/all` | GET | User · operators.read | — | — | — | List transport operators |
| `/api/transport-operator/me/:id` | GET | User · operators.read | `id`: UUID (required) | — | — | Get transport operator |
| `/api/transport-operator/update/:id` | PATCH | User · operators.update | `id`: UUID (required) | — | `branch_id`: UUID (optional)<br>`name`: string (required)<br>`phone`: 10-digit string starting 6–9 (required)<br>`address`: string (optional)<br>`description`: string (optional) | Update transport operator |
| `/api/transport-operator/update/status/:id` | PATCH | User · operators.update | `id`: UUID (required) | — | `status`: active / inactive (required) | Update transport operator status |

## Transports

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/transport/create` | POST | User · transports.create | — | — | `operator`: UUID (required)<br>`vehicle_type`: string (required)<br>`vehicle_name`: string (required)<br>`vehicle_number`: string (required)<br>`location`: string (optional)<br>`destination_ids`: UUID[] (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`cover_image_link`: URL (required)<br>`images_link`: URL[] (optional)<br>`price_valid_from`: YYYY-MM-DD (required)<br>`price_valid_to`: YYYY-MM-DD (required)<br>`base_price`: integer (optional)<br>`currency`: 3-letter string (optional)<br>`description`: string (optional) | Create transport |
| `/api/transport/me/:id` | GET | User · transports.read | `id`: UUID (required) | — | — | Get transport |
| `/api/transport/all` | GET | User · transports.read | — | — | — | List transports |
| `/api/transport/all/operator/:id` | GET | User · transports.read | `id`: UUID (required) | — | — | List transports by operator |
| `/api/transport/update/:id` | PATCH | User · transports.update | `id`: UUID (required) | — | `branch_id`: UUID (optional)<br>`operator`: UUID (required)<br>`vehicle_type`: string (required)<br>`vehicle_name`: string (required)<br>`vehicle_number`: string (required)<br>`location`: string (optional)<br>`destination_ids`: UUID[] (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`cover_image_link`: URL (required)<br>`images_link`: URL[] (optional)<br>`description`: string (optional) | Update transport |
| `/api/transport/update/status/:id` | PATCH | User · transports.update | `id`: UUID (required) | — | `status`: active / inactive (required) | Update transport status |
| `/api/transport/update/price/:id` | PATCH | User · transports.update | `id`: UUID (required) | — | `base_price`: integer (required)<br>`currency`: 3-letter string (optional)<br>`price_valid_from`: YYYY-MM-DD (required)<br>`price_valid_to`: YYYY-MM-DD (required) | Update the catalog rate |

**POST `/api/transport/create`**

```json
{
  "operator": "{{transport_operator_id}}",
  "vehicle_type": "Van",
  "vehicle_name": "Tour Van",
  "vehicle_number": "MH12QA1234",
  "destination_ids": ["{{destination_id}}"],
  "cover_image_link": "https://example.invalid/view.jpg",
  "base_price": 1000,
  "price_valid_from": "2034-01-01",
  "price_valid_to": "2036-12-31",
  "currency": "inr"
}
```

**PATCH `/api/transport/update/:id`**

```json
{
  "branch_id": "{{branch_id}}",
  "operator": "{{transport_operator_id}}",
  "vehicle_type": "Van",
  "vehicle_name": "Tour Van",
  "vehicle_number": "MH12QA1234",
  "destination_ids": ["{{destination_id}}"],
  "cover_image_link": "https://example.invalid/view.jpg"
}
```

## Policies

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/policy/create` | POST | User · policies.create | — | — | `title`: string (required)<br>`description`: string (required) | Create policy |
| `/api/policy/all` | GET | User · policies.read | — | — | — | List policies |
| `/api/policy/all/active` | GET | User · policies.read | — | — | — | List active policies |
| `/api/policy/me/:id` | GET | User · policies.read | `id`: UUID (required) | — | — | Get policy |
| `/api/policy/update/:id` | PATCH | User · policies.update | `id`: UUID (required) | — | `branch_id`: UUID (optional)<br>`title`: string (required)<br>`description`: string (required) | Update policy |
| `/api/policy/update/status/:id` | PATCH | User · policies.update | `id`: UUID (required) | — | `status`: active / inactive (required) | Update policy status |

## Terms

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/term/create` | POST | User · terms.create | — | — | `title`: string (required)<br>`description`: string (required) | Create term |
| `/api/term/all` | GET | User · terms.read | — | — | — | List terms |
| `/api/term/all/active` | GET | User · terms.read | — | — | — | List active terms |
| `/api/term/me/:id` | GET | User · terms.read | `id`: UUID (required) | — | — | Get term |
| `/api/term/update/:id` | PATCH | User · terms.update | `id`: UUID (required) | — | `branch_id`: UUID (optional)<br>`title`: string (required)<br>`description`: string (required) | Update term |
| `/api/term/update/status/:id` | PATCH | User · terms.update | `id`: UUID (required) | — | `status`: active / inactive (required) | Update term status |

## Clients

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/client/create` | POST | User · clients.create | — | — | `client_type`: individual / agent / corporate (optional)<br>`name`: string (required)<br>`company_name`: string (optional)<br>`email`: email string (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`gstin`: string (optional)<br>`address`: string (optional)<br>`city`: string (optional)<br>`state`: string (optional)<br>`country`: string (optional)<br>`notes`: string (optional) | Create client |
| `/api/client/all` | GET | User · clients.read | — | — | — | List clients |
| `/api/client/me/:id` | GET | User · clients.read | `id`: UUID (required) | — | — | Get client |
| `/api/client/all/active` | GET | User · clients.read | — | — | — | List active clients |
| `/api/client/all/search` | GET | User · clients.read | — | `search`: string (required) | — | Search clients |
| `/api/client/all/:client_type` | GET | User · clients.read | `client_type`: individual / agent / corporate (required) | — | — | List clients by type |
| `/api/client/update/:id` | PATCH | User · clients.update | `id`: UUID (required) | — | `branch_id`: UUID (optional)<br>`client_type`: individual / agent / corporate (required)<br>`name`: string (required)<br>`company_name`: string (optional)<br>`email`: email string (optional)<br>`phone`: 10-digit string starting 6–9 (optional)<br>`gstin`: string (optional)<br>`address`: string (optional)<br>`city`: string (optional)<br>`state`: string (optional)<br>`country`: string (optional)<br>`notes`: string (optional) | Update client |
| `/api/client/update/status/:id` | PATCH | User · clients.update | `id`: UUID (required) | — | `status`: active / inactive (required) | Update client status |

**POST `/api/client/create`**

```json
{
  "name": "Avery Example",
  "city": "Pune",
  "state": "Maharashtra",
  "client_type": "individual",
  "email": "avery@example.invalid",
  "phone": "9000000003"
}
```

**PATCH `/api/client/update/:id`**

```json
{
  "branch_id": "{{branch_id}}",
  "name": "Avery Example Revised",
  "city": "Pune",
  "state": "Maharashtra",
  "client_type": "individual",
  "email": "avery@example.invalid",
  "phone": "9000000003"
}
```

## Itineraries

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/itinerary/create` | POST | User · itineraries.create | — | — | `destination_ids`: UUID[] (required)<br>`policy_ids`: UUID[] (optional)<br>`term_ids`: UUID[] (optional)<br>`days`: object[] (optional)<br>`name`: string (required)<br>`cover_image_link`: URL (optional)<br>`images_link`: URL[] (optional)<br>`notes`: string (optional)<br>`base_price`: integer (optional)<br>`currency`: 3-letter string (optional)<br>`inclusions`: string[] (optional)<br>`exclusions`: string[] (optional) | Create itinerary |
| `/api/itinerary/all` | GET | User · itineraries.read | — | — | — | List itineraries |
| `/api/itinerary/all/destination/:id` | GET | User · itineraries.read | `id`: UUID (required) | — | — | List itineraries by destination |
| `/api/itinerary/me/:id` | GET | User · itineraries.read | `id`: UUID (required) | — | — | Get itinerary |
| `/api/itinerary/update/:id` | PATCH | User · itineraries.update | `id`: UUID (required) | — | `destination_ids`: UUID[] (required)<br>`policy_ids`: UUID[] (optional)<br>`term_ids`: UUID[] (optional)<br>`days`: object[] (optional)<br>`name`: string (required)<br>`cover_image_link`: URL (optional)<br>`images_link`: URL[] (optional)<br>`notes`: string (optional)<br>`base_price`: integer (required)<br>`currency`: 3-letter string (optional)<br>`inclusions`: string[] (optional)<br>`exclusions`: string[] (optional) | Update itinerary |
| `/api/itinerary/update/price/:id` | PATCH | User · itineraries.update | `id`: UUID (required) | — | `base_price`: non-negative integer (required) | Update itinerary base price |
| `/api/itinerary/update/status/:id` | PATCH | User · itineraries.update | `id`: UUID (required) | — | `status`: active / inactive / suspended (required) | Update itinerary status |

**POST `/api/itinerary/create`**

```json
{
  "destination_ids": [
    "{{destination_id}}",
    "{{second_destination_id}}"
  ],
  "policy_ids": ["{{policy_id}}"],
  "term_ids": ["{{term_id}}"],
  "name": "Western Ghats",
  "base_price": 5000,
  "currency": "INR",
  "inclusions": [
    "Breakfast"
  ],
  "exclusions": [
    "Flights"
  ],
  "notes": "Confirm the pickup point."
}
```

**PATCH `/api/itinerary/update/:id`**

```json
{
  "destination_ids": [
    "{{second_destination_id}}",
    "{{destination_id}}"
  ],
  "policy_ids": ["{{policy_id}}"],
  "term_ids": ["{{term_id}}"],
  "name": "Western Ghats Revised",
  "base_price": 5000,
  "currency": "INR",
  "inclusions": [
    "Breakfast"
  ],
  "exclusions": [
    "Flights"
  ],
  "notes": "Confirm the pickup point."
}
```

## Itinerary days

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/day/create` | POST | User · itineraries.create | — | — | `itinerary_id`: UUID (required)<br>`day_number`: integer (required)<br>`title`: string (optional)<br>`description`: string (optional)<br>`starting_point`: string (optional)<br>`ending_point`: string (optional)<br>`distance_km`: number (optional)<br>`travel_duration`: string (optional) | Create itinerary day |
| `/api/day/all/:id` | GET | User · itineraries.read | `id`: UUID (required) | — | — | List days by itinerary ID in day order |
| `/api/day/me/:id` | GET | User · itineraries.read | `id`: UUID (required) | — | — | Get itinerary day |
| `/api/day/update/:id` | PATCH | User · itineraries.update | `id`: UUID (required) | — | `day_number`: integer (required)<br>`title`: string (optional)<br>`description`: string (optional)<br>`starting_point`: string (optional)<br>`ending_point`: string (optional)<br>`distance_km`: number (optional)<br>`travel_duration`: string (optional) | Update itinerary day |

**POST `/api/day/create`**

```json
{
  "itinerary_id": "{{itinerary_id}}",
  "day_number": 1,
  "title": "Arrival",
  "description": "Meet at the station"
}
```

**PATCH `/api/day/update/:id`**

```json
{
  "day_number": 1,
  "title": "Arrival Revised",
  "description": "Meet at the station"
}
```

## Quaries

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/quary/create` | POST | User · quaries.create | — | — | `client`: UUID (required)<br>`travel_month`: string (required)<br>`date_from`: YYYY-MM-DD (required)<br>`date_to`: YYYY-MM-DD (required)<br>`adults`: integer (required)<br>`childs`: integer (required)<br>`remark`: string (optional)<br>`itinerary_id`: UUID (optional)<br>`assigned_to`: UUID (optional)<br>`pickup_location`: string (optional)<br>`drop_location`: string (optional)<br>`destination_ids`: UUID[] (required)<br>`currency`: 3-letter string (optional) | Create an enquiry and queue acknowledgement |
| `/api/quary/planner/:id` | GET | quaries.read or own query with quaries.create | Query ID | — | — | Query summary, booking statuses, itinerary days, matching itineraries, hotels and vehicles |
| `/api/quary/all` | GET | User · quaries.read | — | — | — | List quaries |
| `/api/quary/all/me` | GET | User · quaries.read | — | — | — | List enquiries assigned to the signed-in user |
| `/api/quary/all/:client_id` | GET | User · quaries.read | `client_id`: UUID (required) | — | — | List client quaries |
| `/api/quary/me/:id` | GET | User · quaries.read | `id`: UUID (required) | — | — | Get quary |
| `/api/quary/update/:id` | PATCH | User · quaries.update | `id`: UUID (required) | — | `travel_month`: string (required)<br>`date_from`: YYYY-MM-DD (required)<br>`date_to`: YYYY-MM-DD (required)<br>`adults`: integer (required)<br>`childs`: integer (required)<br>`remark`: string (optional)<br>`pickup_location`: string (optional)<br>`drop_location`: string (optional)<br>`destination_ids`: UUID[] (required) | Update quary |
| `/api/quary/assign/:id` | PATCH | User · quaries.update | `id`: UUID (required) | — | `assigned_to`: UUID or null (required) | Assign an employee or clear with null |
| `/api/quary/assign/itinerary/:id` | PATCH | User · quaries.update | `id`: UUID (required) | — | `itinerary_id`: UUID or null (required)<br>`hotel_ids`: ordered UUID array and `transport`: UUID or null (optional, submit together to replace this query’s selections) | Link an itinerary or clear with null |
| `/api/quary/update/status/:id` | PATCH | User · quaries.update | `id`: UUID (required) | — | `status`: pending / draft / confirmed / ongoing / completed / cancelled (required) | Update quary status |
| `/api/quary/discard/:id` | DELETE | User · quaries.delete | `id`: UUID (required) | — | — | Permanently remove a pending query or draft |
| `/api/quary/update/price/:id` | PATCH | User · quaries.update | `id`: UUID (required) | — | `sub_total`: integer (required without itinerary)<br>`discount`: integer (optional)<br>`tax_amount`: integer (optional)<br>`currency`: 3-letter string (optional) | Set pending quary pricing before payment |

The creation drawer derives the travel month from the departure date. The saved query opens at `/queries/[id]`. Use the planner endpoint to reload its details. Each itinerary day accepts a unique nonnegative `day_number`, `title`, `description`, `starting_point`, `ending_point`, numeric `distance_km` and `travel_duration`. Include the day ID to edit it. Send `days` and `removed_day_ids` together to delete specific days. Omitted policy and term lists stay unchanged. Empty lists clear selections. Link the returned ID with `PATCH /api/quary/assign/itinerary/:id` while the query is pending or a draft. Hotel and vehicle selections do not reserve inventory.

Query creation queues an acknowledgement for WhatsApp independently of email delivery. The WhatsApp worker sends it to the client's phone using the configured LeMinAI template, even when the customer has no email address.

**POST `/api/quary/create`**

```json
{
  "client": "{{client_id}}",
  "travel_month": "January",
  "date_from": "2035-01-01",
  "date_to": "2035-01-05",
  "adults": 2,
  "childs": 0,
  "destination_ids": [
    "{{second_destination_id}}",
    "{{destination_id}}"
  ]
}
```

**PATCH `/api/quary/update/:id`**

```json
{
  "travel_month": "January",
  "date_from": "2035-01-01",
  "date_to": "2035-01-05",
  "adults": 2,
  "childs": 0,
  "destination_ids": [
    "{{second_destination_id}}",
    "{{destination_id}}"
  ]
}
```

## Payments

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/payment/create/:id` | PATCH | User · payments.create, quaries.update | `id`: UUID (required) | — | `payment_status`: paid / partial / refunded / completed (required)<br>`payment_method`: cash / upi / neft / rtgs / cheque / gateway (required)<br>`amount`: positive number, ≤2 decimals (required)<br>`idempotency_key`: UUID (required)<br>`notes`: string (optional) | Record a credit or refund by quary ID |
| `/api/payment/all` | GET | User · payments.read | — | — | — | List payments |
| `/api/payment/all/:quary_id` | GET | User · payments.read | `quary_id`: UUID (required) | — | — | Get credits, refunds and balance |

**PATCH `/api/payment/create/:id`**

```json
{
  "payment_status": "partial",
  "payment_method": "cash",
  "amount": 100.25,
  "idempotency_key": "{{idempotency_key}}"
}
```

## Invoices

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/invoice/all` | GET | User · invoices.read | — | — | — | List invoices |
| `/api/invoice/me/:id` | GET | User · invoices.read | `id`: UUID (required) | — | — | Get the invoice and linked records |
| `/api/invoice/download/:id` | GET | User · invoices.read | `id`: UUID (required) | — | — | Download the invoice PDF |
| `/api/invoice/payment/:payment_no` | GET | User · invoices.read | `payment_no`: string (required) | — | — | Find an invoice by payment number |
| `/api/invoice/quary/:quary_id` | GET | User · invoices.read | `quary_id`: UUID (required) | — | — | Get quary invoices |
| `/api/invoice/client/:client_id` | GET | User · invoices.read | `client_id`: UUID (required) | — | — | Get client invoices |

The user profile includes permissions as an array of assigned id, module and action records.

## WhatsApp

| API Endpoint | Method | Authentication / Permission | URL Params | Query Params | Request Body | Description |
|---|---|---|---|---|---|---|
| `/api/whatsapp/send` | POST | User · quaries.update | — | — | `quary_id`: UUID (required)<br>`template_type`: configured notification template key (required)<br>`template_params`: string/number array matching the template placeholders (required)<br>`Idempotency-Key`: optional request header | Queue an approved WhatsApp template to the customer linked to the query |

```json
{
  "quary_id": "{{quary_id}}",
  "template_type": "quary_acknowledgement",
  "template_params": [
    "Q-123",
    "Guest",
    "Europe Tour",
    "2 Jan 2027",
    "8 Jan 2027",
    "2",
    "1"
  ]
}
```

The endpoint returns `202 Accepted`; the WhatsApp worker sends the message through LeMinAI and updates the message status asynchronously. Set one approved template name in `LEMINAI_TEMPLATE_<TEMPLATE_TYPE>` for each template type and set its language in `LEMINAI_TEMPLATE_LANGUAGE`. For the `query_received` acknowledgement template, named body parameters are sent as `number` (enquiry number), `client` (client name), `itinerary` (itinerary name), `travelfrom`, `travelto`, `adults`, and `childrens`. When retrying a request, reuse its `Idempotency-Key` header to avoid duplicate sends.

Configure `LEMINAI_API_URL`, `LEMINAI_API_KEY`, `LEMINAI_TEMPLATE_LANGUAGE`, and the `LEMINAI_TEMPLATE_*` values in the server environment. Each configured template name must match an approved LeMinAI template, including its language and body parameters.
