# Example Test Cases

## Driver Account and Vehicles
1. Register a driver with a valid name, email, phone number, password, and vehicle.
2. Confirm the new account opens the home screen and the vehicle is available for booking.
3. Add another vehicle from **Manage my vehicles** and confirm it appears in the list.
4. Attempt to register a duplicate email, phone number, or vehicle registration; confirm the app explains why it was rejected.

## Station Locator
1. Log in with the demo credentials.
2. Confirm the home screen displays the station map, station cards, connector type, price, and available slots.
3. Select a station card and confirm its details are preselected in the booking form.

## Booking
1. Login with demo credentials.
2. Navigate to the booking screen and reserve a station.
3. Confirm the API returns a booking ID and station name.

## Payments
1. Open the payments screen.
2. Enter an amount, method, and phone number.
3. Confirm the payment endpoint returns a successful status and encrypted payload.

## Route Recommendations
1. Open **Plan an eco-route** from the home screen.
2. Choose a starting point and destination, then enter a battery level between 0 and 100 and traffic level between 1 and 10.
3. Confirm a recommended available station, estimated trip time, estimated charging cost, and route map are shown.
4. Enter an invalid battery level, traffic level, or starting point and confirm a useful validation message is shown.

## Offline caching
1. Launch the app with the backend running once to cache station data.
2. Stop the backend and reopen the app.
3. Confirm the home screen still displays cached station markers.
4. Confirm the screen labels the information as offline/cached and does not imply that a new booking or payment was completed offline.

## Data persistence
1. Sign in with the demo driver and reserve a slot.
2. Stop the backend, then start it again.
3. Confirm the reservation is still listed on the home screen after the restart.

## Administrator panel
1. Open `http://localhost:3000/admin` in a browser.
2. Sign in with the administrator credentials; confirm the registered-user table appears.
3. Confirm each row shows the user's contact details, role, vehicles, bookings, payments and total paid.
4. Sign in with the driver account instead and confirm the panel reports that the account lacks administrator access.
5. Call `/api/admin/users` with a driver token and confirm the API returns `403`.
