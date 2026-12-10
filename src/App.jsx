import { Box, CssBaseline } from '@mui/material'
import { ThemeProvider } from '@mui/material/styles'
import ChatWindow from './components/ChatWindow'
import ChatWindowV2 from './components/ChatWindowV2'
import { AuthProvider } from './context/AuthContext'
import theme from './theme/theme'

function App() {
  const ChatView = new URLSearchParams(window.location.search).get('v') === '2'
    ? ChatWindowV2
    : ChatWindow

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AuthProvider>
        <Box sx={{ width: '100%', minHeight: '100dvh' }}>
          <ChatView />
        </Box>
      </AuthProvider>
    </ThemeProvider>
  )
}

export default App
