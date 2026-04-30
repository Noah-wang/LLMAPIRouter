import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import Login from './pages/Login'
import Layout from './components/Layout'
import Home from './pages/Home'
import Models from './pages/Models'
import Playground from './pages/Playground'
import MyKeys from './pages/MyKeys'
import Usage from './pages/Usage'
import Profile from './pages/Profile'
import TopUp from './pages/TopUp'

function PrivateRoute({ children }: { children: React.ReactNode }) {
  return localStorage.getItem('token') ? <>{children}</> : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/" element={<PrivateRoute><Layout /></PrivateRoute>}>
          <Route index element={<Navigate to="/home" replace />} />
          <Route path="home"       element={<Home />} />
          <Route path="playground" element={<Playground />} />
          <Route path="models"     element={<Models />} />
          <Route path="keys"    element={<MyKeys />} />
          <Route path="topup"   element={<TopUp />} />
          <Route path="usage"   element={<Usage />} />
          <Route path="profile" element={<Profile />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
