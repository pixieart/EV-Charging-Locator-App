from docx import Document
from docx.shared import Inches, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.enum.table import WD_TABLE_ALIGNMENT, WD_CELL_VERTICAL_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

OUT = 'EV_Charging_Locator_Code_Reference_Guide.docx'
doc = Document()
sec = doc.sections[0]
sec.top_margin, sec.bottom_margin = Inches(.8), Inches(.75)
sec.left_margin, sec.right_margin = Inches(.75), Inches(.7)

for name, size in [('Normal', 10.5), ('Title', 18), ('Heading 1', 14), ('Heading 2', 12), ('Heading 3', 11)]:
    s = doc.styles[name]
    s.font.name = 'Aptos' if name == 'Normal' else 'Aptos Display'
    s._element.rPr.rFonts.set(qn('w:ascii'), s.font.name)
    s._element.rPr.rFonts.set(qn('w:hAnsi'), s.font.name)
    s.font.size = Pt(size)
    s.font.color.rgb = RGBColor(0, 0, 0)
    if name != 'Normal': s.font.bold = True
    s.paragraph_format.space_after = Pt(6)
    if name.startswith('Heading'): s.paragraph_format.space_before = Pt(12)

def shade(cell, color='D9EAD3'):
    tcPr = cell._tc.get_or_add_tcPr(); shd = OxmlElement('w:shd'); shd.set(qn('w:fill'), color); tcPr.append(shd)

def mark_header(row):
    trPr = row._tr.get_or_add_trPr(); el = OxmlElement('w:tblHeader'); el.set(qn('w:val'), 'true'); trPr.append(el)

def table(headers, rows, widths=None):
    t=doc.add_table(rows=1, cols=len(headers)); t.style='Table Grid'; t.alignment=WD_TABLE_ALIGNMENT.CENTER; mark_header(t.rows[0])
    for i,h in enumerate(headers):
        c=t.rows[0].cells[i]; c.text=h; shade(c); c.vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.CENTER
        for r in c.paragraphs[0].runs: r.bold=True
    for row in rows:
        cells=t.add_row().cells
        for i,value in enumerate(row):
            cells[i].text=value; cells[i].vertical_alignment=WD_CELL_VERTICAL_ALIGNMENT.TOP
            for p in cells[i].paragraphs: p.paragraph_format.space_after=Pt(2); p.paragraph_format.line_spacing=1.0
    if widths:
        for row in t.rows:
            for i,w in enumerate(widths): row.cells[i].width=Inches(w)
    doc.add_paragraph()

def h1(text):
    p=doc.add_paragraph(style='Heading 1'); p.alignment=WD_ALIGN_PARAGRAPH.CENTER; p.add_run(text)
def h2(text): doc.add_paragraph(text, style='Heading 2')
def h3(text): doc.add_paragraph(text, style='Heading 3')
def p(text, bold_start=None):
    para=doc.add_paragraph()
    if bold_start and text.startswith(bold_start): para.add_run(bold_start).bold=True; para.add_run(text[len(bold_start):])
    else: para.add_run(text)
def bullet(text): doc.add_paragraph(text, style='List Bullet')
def pagebreak(): doc.add_page_break()

title=doc.add_paragraph(style='Title'); title.alignment=WD_ALIGN_PARAGRAPH.CENTER; title.add_run('EV Charging Locator Code Reference Guide')
sub=doc.add_paragraph(); sub.alignment=WD_ALIGN_PARAGRAPH.CENTER; sub.add_run('Presentation support document for explaining the implementation').italic=True
doc.add_paragraph()
p('Purpose: Use this guide to quickly locate the right source file and explain its responsibility when a lecturer asks about a feature, database rule, security control, test, or user interface behavior.')
h2('How to Use This Guide')
bullet('Start with the feature in the question, then open the listed file in your code editor.')
bullet('Use the “Say this during presentation” wording as a short, accurate answer.')
bullet('Package-lock files and the SQLite database file are not explained because they are generated dependency/data files, not application logic.')
bullet('All payments, refunds, station records, and wallet balances are simulated for this academic prototype; no real money or live station-provider data is used.')

h1('1 Project Structure at a Glance')
table(['Folder or File','What it contains','Presentation explanation'], [
('frontend','Responsive user-facing web interface','This is where drivers register, find stations, book, pay and use the wallet.'),
('backend','Express API, SQLite database logic and admin console','This is where validation, authentication, booking rules, payments and persistent storage are enforced.'),
('docs','Manual test scenarios','These steps show how important workflows can be demonstrated.'),
('README.md','Setup and project-scope notes','Use it to explain how to start the system and what is simulated.'),
('EV_Charging_Locator_Implementation_Documentation.docx','Academic implementation report','Contains diagrams, requirements, testing and recommendations.')
], [1.65,2.55,2.9])

h1('2 Frontend User Interface')
p('The frontend is a responsive web interface built with React Native, Expo and React Native Web. It calls the backend through the helper functions in frontend/src/api.js.')
frontend = [
('frontend/App.js','Application entry point and navigation stack. Restores the saved token, then chooses Login or Home. Declares routes for Login, Register, Vehicles, Home, Booking and Payments.','If a user is signed in, App.js reads the token and opens Home; otherwise it opens Login.'),
('frontend/app.config.js','Expo configuration. Supplies app metadata and optional API-base URL configuration.','This configuration allows the frontend to know where the backend API is running.'),
('frontend/src/api.js','Central API client. Defines login, registration, station, booking, cancellation/refund, wallet, payment and route request functions.','The screens do not directly construct API calls; api.js keeps every backend request in one reusable place.'),
('frontend/src/storage.js','Browser/session storage wrapper. Stores the sign-in token and station cache.','The token is stored per browser session, while cached station data is stored locally for offline viewing.'),
('frontend/src/cacheLogic.js','Offline station-cache decisions. Prefers live API station data and uses saved data when the request fails.','Offline mode only shows the last saved station list; it does not create bookings or payments without the server.'),
('frontend/src/screens/LoginScreen.js','Login form. Sends credentials to the API, stores the returned token and opens Home.','LoginScreen authenticates the driver; the backend returns a JWT token used on protected requests.'),
('frontend/src/screens/RegisterScreen.js','New-driver registration, vehicle-type selection and initial vehicle registration. Uses a stable vehicle key so typing does not remount the field.','The stable key fixes the earlier typing issue: typing a registration no longer causes the input to lose focus after each character.'),
('frontend/src/screens/VehiclesScreen.js','Lists registered vehicles and lets the signed-in driver add another vehicle.','A driver can only reserve with a vehicle registered to that account; the backend also validates this rule.'),
('frontend/src/screens/HomeScreen.js','Main dashboard. Loads/caches stations, displays map controls and bookings, requests routes, and starts the change-booking/refund process.','HomeScreen is the central driver view. It shows available stations and lets a future booking be changed, with eligible simulated payment value credited to the wallet.'),
('frontend/src/screens/BookingScreen.js','Station search and reservation form. Loads profile/stations, validates time and vehicle, and creates a booking.','This screen uses the selected station and vehicle to request a reservation. The server is the final authority for conflicts.'),
('frontend/src/screens/PaymentsScreen.js','Payment form and receipt. Lets a driver choose simulated M-Pesa or EV Wallet.','The wallet can pay for a replacement booking after a previous paid booking was cancelled and credited; no real money is transferred.'),
('frontend/src/components/HomeMap.web.js','Leaflet map implementation for browsers. Draws station markers, focuses a station and draws an optional route line.','On the web, Leaflet renders the interactive map and route line.'),
('frontend/src/components/HomeMap.native.js','Native map counterpart using react-native-maps.','This is the platform-specific version used if the project is later run natively.'),
('frontend/src/components/RouteMap.web.js','Creates a browser map route view and external directions URL helper.','It provides route-focused map display for the web build.'),
('frontend/src/components/RouteMap.native.js','Calculates a map region and displays a native route map.','It is the native counterpart for route display.'),
('frontend/src/components/PasswordVisibilityToggle.js','Reusable control that shows or hides password text.','This component improves usability while keeping password visibility under user control.')
]
table(['File','What it does','Say this during presentation'], frontend, [2.05,2.85,2.35])

pagebreak(); h1('3 Backend API and Business Rules')
p('The backend uses Node.js and Express. It is the authoritative layer: it validates requests, authenticates users, applies booking rules, records simulated payments and maintains the SQLite database.')
backend = [
('backend/server.js','Minimal server launcher. Imports the Express application and listens on port 3000 unless PORT is supplied.','server.js starts the API. The route definitions themselves are kept separately in src/app.js.'),
('backend/src/app.js','Main Express application. Sets middleware; creates JWTs; hashes/checks passwords; encrypts payment payloads; defines all API endpoints; ranks route suggestions; and applies authorization.','This is the main business-logic file. It contains the protected API routes and applies rules before data is saved.'),
('backend/src/db.js','Creates the SQLite database, enables foreign keys, defines tables/indexes, seeds stations and resets data for tests.','db.js creates the persistent schema. Foreign keys and unique constraints protect data integrity even if a client sends invalid data.'),
('backend/src/repository.js','Database access layer. Contains reusable SQLite queries for users, vehicles, stations, bookings, payments, wallet transactions and admin summaries.','repository.js separates SQL/database access from HTTP routes, making the code easier to maintain and test.'),
('backend/src/seedStations.js','Defines the 25 simulated academic stations, including coordinates, connector type, available slots and price.','The station network is deliberately synthetic for the demo; it is not live infrastructure data.'),
('backend/src/seedAccounts.js','Creates the demo driver and administrator accounts when missing. Uses scrypt password hashing.','These are seeded presentation accounts. Passwords are stored as salted hashes, not plain text.'),
('backend/admin/index.html','Browser-based administrator console. Authenticates with the admin API and displays users, vehicles, bookings, payments and station summary.','The admin console is read-only in the current demo. Adding/editing station records is documented as future work.'),
('backend/tests/app.test.js','Automated API tests. Covers authentication, vehicles, stations, route suggestions, bookings, payments, refunds, wallet use and access control.','The automated tests show that the important server rules work consistently; the current suite has 17 passing tests.')
]
table(['File','What it does','Say this during presentation'], backend, [2.05,2.85,2.35])

h2('Key API Endpoints')
table(['Endpoint','Purpose','Important rule'], [
('POST /api/auth/register','Create driver and vehicle(s)','Email, phone number and vehicle registration must be unique.'),
('POST /api/auth/login','Authenticate user','Returns a signed JWT for protected routes.'),
('GET /api/stations','Retrieve station dataset','Returns 25 simulated academic stations.'),
('POST /api/bookings','Create reservation','Checks vehicle ownership, one booking per vehicle/day and one-hour station conflict.'),
('POST /api/bookings/:id/cancel','Cancel future booking','Paid eligible booking becomes a simulated wallet refund.'),
('GET /api/wallet','Show wallet balance/history','Balance equals the sum of wallet transactions.'),
('POST /api/payments','Record payment','Supports simulated M-Pesa or wallet debit; wallet balance must be enough.'),
('POST /api/route-optimization','Rank suggestions','Uses distance, price, availability, battery level and traffic input.'),
('GET /api/admin/users','Admin user summary','Requires JWT role of administrator.')
], [2.1,2.2,2.95])

h1('4 Data Model and Security Talking Points')
table(['Topic','Code location','Short explanation'], [
('Users and vehicles','db.js and repository.js','A user can own multiple vehicles. Unique email, phone and registration constraints prevent duplicate identities and vehicles.'),
('Bookings','app.js and db.js','A booking records user, station, vehicle and slot time. The system blocks overlapping station slots and repeat daily booking for the same vehicle.'),
('Payments','app.js and repository.js','Payments are simulated. The encrypted payload demonstrates how payment data could be protected in transit/storage.'),
('EV Wallet','app.js, db.js and repository.js','A refund creates a positive wallet transaction; wallet payment creates a negative transaction. Balance is calculated, not manually typed.'),
('Authentication','app.js','JWT middleware checks the bearer token. Admin routes also check the role claim.'),
('Password protection','seedAccounts.js and app.js','Passwords are salted and hashed with scrypt; the system compares hashes rather than storing a readable password.'),
('Offline access','storage.js, cacheLogic.js and HomeScreen.js','Only station information is cached. Booking and payment still need the server, preventing misleading offline confirmations.')
], [1.55,2.2,3.5])

pagebreak(); h1('5 Feature Mechanisms and Technical Concepts')
p('This section explains the mechanism behind each feature. It is important to distinguish what the prototype actually implements from what would be required in a production system.')

h2('5.1 Data and Dataset Design')
p('The project has two different kinds of data. The first is the station dataset, which is a static, simulated operational dataset. The second is optional training data entered for the route-prediction demonstration model. The project does not train a model on a large external EV dataset.')
table(['Data item','Where it comes from','Fields or structure','How it is used','Important limitation'], [
('Station dataset','backend/src/seedStations.js','25 records: id, name, address, city, latitude, longitude, availableSlots, connectorType, pricePerKwh, dataSource and networkStatus.','Populates map markers, station search, booking selection and route ranking.','Synthetic academic data; not live operator data or real-time availability.'),
('User data','Registration form, then SQLite users and vehicles tables.','Full name, email, phone, hashed password, role; vehicle type and registration.','Authentication, authorization and vehicle ownership validation.','Production deployment needs privacy notices, consent and stronger operations controls.'),
('Booking data','Created through POST /api/bookings.','User, station, vehicle, slotTime, reservationDay and createdAt.','Prevents scheduling conflicts and shows future reservations.','No connection to physical charger hardware.'),
('Payment and wallet data','Created by simulated payment/refund routes.','Amount, method, status, encrypted payload; wallet debit/credit transactions.','Demonstrates payment lifecycle, refund and reuse of credit.','No real M-Pesa transaction, account balance or bank integration.'),
('AI training samples','Typed or sent to /api/ai-route/train during a demo.','distanceKm, batteryLevel, trafficLevel, etaMinutes and optional estimatedCost.','Trains a small in-memory linear model for ETA/cost prediction.','Data is temporary, user-provided and lost when the server restarts.')
], [1.2,1.55,2.1,1.65,1.55])

h2('5.2 Route Suggestion Is a Heuristic')
p('The normal “best station” result is primarily a rule-based heuristic, not a black-box AI system. A heuristic is a transparent scoring method that ranks options using chosen rules. The code filters out stations with zero available slots, calculates distance using the Haversine formula, calculates a score for each remaining station, sorts by the score and returns the best three.')
table(['Part of score','Formula or behavior','Meaning'], [
('Distance from driver','distanceFromDriverKm × 4','Nearby chargers are preferred strongly.'),
('Distance from station to destination','distanceToDestinationKm × 2','A charger that keeps the driver closer to the overall journey is preferred.'),
('Charging price','pricePerKwh','Lower-priced stations are preferred, all else equal.'),
('Low-battery penalty','max(0, 30 - batteryLevel) × 0.5','When battery is below 30%, the score adds urgency; this prototype uses one transparent rule.'),
('Availability filter','availableSlots > 0','Full stations are excluded before ranking.')
], [2.05,3.2,2.8])
p('Lower score means a better recommendation. This is easy to explain because every factor and weight appears directly in backend/src/app.js. In a production system, the weights should be calibrated with real journey, charger-reliability and user-preference data.')

h2('5.3 AI Type Used in the Prototype')
p('The optional AI feature is supervised machine learning using multiple linear regression trained by gradient descent. It is supervised because training samples provide input values and a known target value such as etaMinutes or estimatedCost. It is regression because it predicts a numeric quantity, not a category such as “good” or “bad”.')
table(['Concept','How this project implements it','How to explain it'], [
('Inputs or features','distanceKm, batteryLevel and trafficLevel.','These are the variables the model uses to make a numeric prediction.'),
('Target or label','etaMinutes; estimatedCost is optional.','The target is the answer supplied in each training example that the model tries to learn.'),
('Model equation','prediction = w0 + w1×distance + w2×battery + w3×traffic.','Each weight shows how strongly an input affects the predicted result.'),
('Training method','Gradient descent updates weights over 5,000 iterations with a small learning rate.','The code repeatedly reduces prediction error by adjusting the weights a little at a time.'),
('Error','prediction minus actual target.','The difference tells the algorithm how wrong its current estimate is.'),
('Output','Predicted ETA and, if cost samples were supplied, predicted cost.','The output is rounded and limited to at least one minute/KES for a usable display.'),
('Model storage','In-memory routeModel object.','This is suitable for a demonstration only; it is not persistent or production-trained.')
], [1.6,3.35,3.1])
p('Important answer: The application can work without training the model because the standard station ranking uses the heuristic. The linear model only replaces the default ETA/cost display after training samples have been supplied. It is therefore accurate to call it a simple AI/ML demonstration module, not an advanced predictive navigation system.')

h2('5.4 Distance, Maps and Route Geometry')
table(['Mechanism','How it works','Why it is used'], [
('Haversine distance','Converts latitude/longitude differences to radians and estimates straight-line distance on a sphere with Earth radius 6,371 km.','Supports consistent station ranking without needing a commercial map-distance API.'),
('Leaflet map','HomeMap.web.js creates a browser map and station markers from station coordinates.','Shows where simulated stations are located and lets the user select one.'),
('Browser geolocation','The Home screen can request location permission and also offers manual location selection.','Lets the driver choose a starting point while retaining a fallback if permission is denied.'),
('OSRM service','getRoadRoute requests driving-route geometry using start/end coordinates.','Draws a road-shaped route line when the public service is available.'),
('Fallback behavior','If road geometry fails, the application still retains station and ranking information.','The core booking workflow should not fail because an external routing service is unavailable.')
], [1.65,3.5,2.9])

h2('5.5 Authentication and Authorization')
table(['Mechanism','Sequence','Reason'], [
('Password hashing','Registration stores a salted scrypt hash, not the password. Login hashes the entered password with the stored salt and compares the result safely.','A database leak should not reveal readable passwords.'),
('JWT token','Successful login signs a token containing email and role, with an eight-hour expiry. The frontend sends it as a Bearer token.','The server can identify the caller on protected API routes without storing a session in memory.'),
('Authentication middleware','authenticateToken verifies the signature and expiry before continuing.','Prevents unauthenticated access to stations, bookings, payments and wallet data.'),
('Role authorization','authorizeAdmin checks that the JWT role equals admin.','A driver token receives HTTP 403 when attempting admin-only endpoints.'),
('Input normalization','Email is lowercased; phone spacing is removed; vehicle registration is trimmed and uppercased.','Avoids duplicate records caused by different formatting of the same value.')
], [1.7,3.65,2.7])

h2('5.6 Database Integrity Mechanisms')
table(['Mechanism','Database rule','Effect'], [
('Primary keys','Each table has an id primary key.','Every record has a unique identity.'),
('Foreign keys','Vehicles, bookings and wallet transactions reference users; bookings reference stations.','Related records remain consistent; deleting a user can cascade to dependent data where configured.'),
('Unique fields','users.email, users.phone_number and vehicles.registration are unique.','Stops duplicate accounts and duplicate vehicle registrations.'),
('Booking uniqueness','UNIQUE(vehicle_registration, reservation_day).','A single vehicle cannot reserve more than one slot on one day.'),
('Station/day index','idx_bookings_station_day.','Speeds up conflict checking for a station on a selected day.'),
('Wallet ledger','Wallet balance is SUM(amount) over wallet_transactions. Refunds are positive; wallet payments are negative.','Maintains an auditable balance calculation instead of allowing a client to set a balance directly.'),
('Transactions','Cancellation/payment operations use SQLite transactions.','Related changes succeed together or fail together, reducing partial updates.')
], [1.75,3.35,2.95])

h2('5.7 Booking, Payment and Refund Lifecycle')
table(['Step','Mechanism','Control'], [
('1. Driver selects station, time and vehicle','BookingScreen sends the selection to the API.','Client validates basic form input; server repeats all important validation.'),
('2. Server validates booking','Checks station exists, valid time, registered vehicle, daily rule and one-hour station conflict.','The server is authoritative because browser data can be changed by a user.'),
('3. Simulated payment','PaymentsScreen sends M-Pesa or Wallet choice. API writes a payment record.','Wallet payment is rejected if wallet balance is below the amount.'),
('4. Change future booking','HomeScreen calls the cancellation endpoint.','Past/current bookings cannot be cancelled through this flow.'),
('5. Refund to wallet','Associated succeeded payment becomes refunded; a positive ledger transaction is inserted; booking is removed.','All changes run inside a database transaction.'),
('6. Replacement payment','Driver books another future slot and chooses EV Wallet.','A negative wallet transaction is added only after sufficient-balance validation.')
], [1.45,3.75,2.85])

h2('5.8 Offline Cache Mechanism')
p('When the Home screen receives a usable station array from the server, it serializes the list into local storage. On a later request failure, cacheLogic.js safely parses that saved JSON and returns it with isOffline set to true. The interface labels the data as saved/offline. The cache contains station information only; authentication, booking, payment, refund and wallet operations all require the server.')

h2('5.9 What Is Simulated and What Is Real Code')
table(['Feature','Implemented in code?','Live/real-world integration?'], [
('Responsive web user interface','Yes','Runs locally in a browser.'), ('SQLite persistence and integrity rules','Yes','Runs locally in the project database.'), ('JWT authentication and role checks','Yes','Implemented for the local prototype.'), ('Station dataset','Yes','Simulated academic records, not verified provider feeds.'), ('M-Pesa payment','Simulated workflow only','No Safaricom/M-Pesa transaction is initiated.'), ('EV Wallet','Simulated ledger only','No real funds or withdrawals.'), ('OSRM road route geometry','Optional external request','Public routing service; availability is outside this project.'), ('AI/ML route prediction','Simple in-memory regression demonstration','Not trained on a real validated EV dataset.')
], [2.45,2.35,3.25])

pagebreak(); h1('6 Likely Lecturer Questions and Answers')
questions = [
('Why did you use SQLite?','SQLite is lightweight, file-based and suitable for an academic prototype. It still supports SQL, foreign keys, indexes and unique constraints. A production system could move to a managed server database.'),
('How do you prevent a driver from booking another person’s vehicle?','The booking endpoint checks that the vehicle type and registration belong to the authenticated user before it creates a reservation.'),
('How do you prevent two bookings at almost the same time?','The server checks station bookings on the requested day and rejects a requested time within one hour of an existing reservation; it suggests a later time.'),
('Is M-Pesa integrated?','No. It is a simulated M-Pesa workflow for the academic demo. The UI clearly states that no money is transferred.'),
('How does the wallet work?','When a future paid demo booking is cancelled, its simulated payment is marked refunded and recorded as wallet credit. The credit can fund a replacement booking.'),
('Is the wallet real money?','No. It only represents simulated refund credit in this prototype and no real funds are stored.'),
('How is the best station selected?','The backend ranks available stations using a heuristic that considers driver-to-station distance, station-to-destination distance, price, battery level and traffic input.'),
('Is the route AI?','The project includes a simple trainable in-memory linear demonstration model, but the standard route suggestion is a transparent heuristic. It is not production AI or live traffic prediction.'),
('What happens without internet?','The system can show previously cached station information. It does not falsely claim that a booking or payment has completed offline.'),
('Why are station records simulated?','Verified live station data and provider integration are outside the academic prototype scope. The records are labelled as simulated academic data.'),
('Can the admin add a station?','Not in the current prototype. The admin console is read-only. A controlled station-management module is documented as future work.'),
('What fixed the vehicle typing issue?','The registration value had been used in a React key, so each new character remounted the field. The key is now stable, so the field keeps focus while typing.')
]
table(['Likely question','Answer'], questions, [2.15,5.1])

h1('7 Demonstration Order')
for item in [
'Start backend, then start the responsive web frontend.',
'Sign in as the demo driver and show the station map, filters and station card.',
'Open a station booking, select a registered vehicle and create a reservation.',
'Use the simulated M-Pesa payment screen and show that no money transfers.',
'Return to Home, choose Change booking and refund to wallet, then create another booking.',
'Use EV Wallet on the payment screen to demonstrate reuse of the simulated refunded value.',
'Open the administrator console using the administrator account and show the read-only user and station summary.',
'If asked about code, open the relevant file from Sections 2-4 of this guide.'
]: bullet(item)

h2('Presentation Login Details')
table(['Role','Email','Password'], [('Demo driver','demo@ev.app','password123'), ('Administrator','admin@ev.app','adminpassword123')], [1.6,2.7,2.9])

doc.core_properties.title = 'EV Charging Locator Code Reference Guide'
doc.core_properties.author = 'Laura Okari Migosi'
doc.save(OUT)
print(OUT)
