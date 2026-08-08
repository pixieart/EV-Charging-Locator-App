# Example Test Cases

## Booking
1. Login with demo credentials.
2. Navigate to the booking screen and reserve a station.
3. Confirm the API returns a booking ID and station name.

## Payments
1. Open the payments screen.
2. Enter an amount, method, and phone number.
3. Confirm the payment endpoint returns a successful status and encrypted payload.

## Offline caching
1. Launch the app with the backend running once to cache station data.
2. Stop the backend and reopen the app.
3. Confirm the home screen still displays cached station markers.
