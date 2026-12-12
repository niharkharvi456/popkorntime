import { Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Missing } from './components/Shared.jsx';
import { CinemaDetails, Cinemas, Credits, Experiences, FilmList, Home, MovieDetails, Offers, Showtimes, Trailers } from './pages/Discovery.jsx';
import { Bookings, Checkout, Food, Profile, Seats, Ticket } from './pages/Booking.jsx';

function SeatRoute() {
  const { id } = useParams();
  const { search } = useLocation();
  return <Seats key={id + search} />;
}

export default function DemoRoutes() {
  return <Routes>
    <Route path="/" element={<Home />} />
    <Route path="/now-showing" element={<FilmList />} />
    <Route path="/coming-soon" element={<FilmList upcoming />} />
    <Route path="/movies/:id" element={<MovieDetails />} />
    <Route path="/cinemas" element={<Cinemas />} />
    <Route path="/cinemas/:id" element={<CinemaDetails />} />
    <Route path="/offers" element={<Offers />} />
    <Route path="/experiences" element={<Experiences />} />
    <Route path="/trailers" element={<Trailers />} />
    <Route path="/showtimes/:id" element={<Showtimes />} />
    <Route path="/seats/:id" element={<SeatRoute />} />
    <Route path="/food" element={<Food />} />
    <Route path="/checkout" element={<Checkout />} />
    <Route path="/confirmation/:reference" element={<Ticket />} />
    <Route path="/bookings" element={<Bookings />} />
    <Route path="/profile" element={<Profile />} />
    <Route path="/credits" element={<Credits />} />
    <Route path="*" element={<Missing />} />
  </Routes>;
}
