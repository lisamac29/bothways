// Must come first: it takes sign-in tokens out of the address before the router can copy them into browser history.
import './src/backend/signInLink';
import 'expo-router/entry';
