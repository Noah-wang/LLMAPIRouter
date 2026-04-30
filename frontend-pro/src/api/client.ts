import axios from 'axios'

const client = axios.create({ baseURL: '/api' })
const loginPath = `${import.meta.env.BASE_URL}login`

client.interceptors.request.use((config) => {
  const token = localStorage.getItem('token')
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

client.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('token')
      localStorage.removeItem('user')
      window.location.href = loginPath
    }
    return Promise.reject(err)
  }
)

export default client
