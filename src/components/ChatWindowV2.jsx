import { useCallback, useEffect, useRef, useState } from 'react'
import ArrowForwardIcon from '@mui/icons-material/ArrowForward'
import DarkModeOutlinedIcon from '@mui/icons-material/DarkModeOutlined'
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined'
import { Avatar, Box, Button, CircularProgress, IconButton, Paper, Stack, TextField, Typography } from '@mui/material'
import { useAuth } from '../context/AuthContext'
import useChatStream from '../hooks/useChatStream'

function isCardFreezeRequest(content) {
  return /\b(freeze|block|lock)\b/i.test(content) && /\b(card|debit|credit)\b/i.test(content)
}

function CardFreezeActions({ message, onSubmitCardFreeze, isDark }) {
  const [selectedCardId, setSelectedCardId] = useState('')
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const activeCards = message.cards.filter((card) => card.status === 'active')
  const selectedCard = activeCards.find((card) => card.card_id === selectedCardId)

  const runAction = async () => {
    if (!selectedCard || otp.length !== 6) return
    setBusy(true)
    setError('')
    try {
      await onSubmitCardFreeze(message, selectedCard, otp)
      setOtp('')
    } catch (actionError) {
      setError(actionError.message)
      setOtp('')
    } finally {
      setBusy(false)
    }
  }

  if (message.complete) return null

  return (
    <Stack spacing={1} sx={{ mt: 1 }}>
      {message.cards.map((card) => (
        <Button
          key={card.card_id}
          variant={selectedCardId === card.card_id ? 'contained' : 'outlined'}
          disabled={busy || card.status !== 'active'}
          onClick={() => {
            setSelectedCardId(card.card_id)
            setOtp('')
            setError('')
          }}
          sx={{
            whiteSpace: 'normal',
            textAlign: 'left',
            color: isDark ? '#F1F5F9' : '#111111',
            borderColor: isDark ? '#444444' : '#d1d5db',
          }}
        >
          {card.name} ···· {card.last_4} ({card.status})
        </Button>
      ))}
      {selectedCard ? (
        <>
          <Typography variant="caption">
            Enter your one-time code here. It will not be sent in chat.
          </Typography>
          <TextField
            type="password"
            label="6-digit verification code"
            value={otp}
            onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
            slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 6, 'aria-label': '6-digit verification code' } }}
            disabled={busy}
            size="small"
            sx={isDark ? {
              '& .MuiInputLabel-root': { color: '#b3b3b3' },
              '& .MuiOutlinedInput-root': {
                color: '#ffffff',
                '& fieldset': { borderColor: '#444444' },
              },
            } : undefined}
          />
          <Button variant="contained" disabled={busy || otp.length !== 6} onClick={runAction}>
            Verify and freeze card
          </Button>
        </>
      ) : null}
      {error ? <Typography role="alert" variant="caption" color="error">{error}</Typography> : null}
    </Stack>
  )
}

function TransferActions({ message, onSubmitTransfer, isDark }) {
  const [otp, setOtp] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const runAction = async () => {
    setBusy(true)
    setError('')
    try {
      await onSubmitTransfer(message, message.mfaRequired ? otp : undefined)
      setOtp('')
    } catch (actionError) {
      setError(actionError.message)
      if (message.mfaRequired) setOtp('')
    } finally {
      setBusy(false)
    }
  }

  if (message.status !== 'PENDING_CONFIRMATION') return null

  return (
    <Stack spacing={1} sx={{ mt: 1 }}>
      {message.mfaRequired ? (
        <>
          <TextField
            label="6-digit verification code"
            value={otp}
            onChange={(event) => setOtp(event.target.value.replace(/\D/g, '').slice(0, 6))}
            slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 6, 'aria-label': '6-digit verification code' } }}
            disabled={busy}
            size="small"
            sx={isDark ? {
              '& .MuiInputLabel-root': { color: '#b3b3b3' },
              '& .MuiOutlinedInput-root': {
                color: '#ffffff',
                '& fieldset': { borderColor: '#444444' },
              },
            } : undefined}
          />
          <Button variant="contained" disabled={busy || otp.length !== 6} onClick={runAction}>
            Verify and send transfer
          </Button>
        </>
      ) : (
        <Button variant="contained" disabled={busy} onClick={runAction}>
          Confirm transfer
        </Button>
      )}
      {error ? <Typography role="alert" variant="caption" color="error">{error}</Typography> : null}
    </Stack>
  )
}

export default function ChatWindowV2({
  url = import.meta.env.VITE_CHAT_WS_URL,
  sseUrl = import.meta.env.VITE_CHAT_SSE_URL,
}) {
  const {
    lastActivityAt,
    idleTimeoutSeconds,
    startSandboxSession,
    endSandboxSession,
    recordSessionActivity,
    setRealtimeOnline,
  } = useAuth()
  const [colorMode, setColorMode] = useState('light')
  const [draft, setDraft] = useState('')
  const [sessionError, setSessionError] = useState('')
  const [sessionReady, setSessionReady] = useState(false)
  const [pendingMessage, setPendingMessage] = useState(null)
  const [cardLookupBusy, setCardLookupBusy] = useState(false)
  const pendingMessageRef = useRef(null)
  const sessionReadyRef = useRef(false)
  const sessionStartRef = useRef(null)
  const sendMessageRef = useRef(null)
  const connectionStateRef = useRef('idle')
  const expirationStartedRef = useRef(false)
  const conversationRef = useRef(null)
  const handleConnectionChange = useCallback((isConnected) => {
    const queuedMessage = pendingMessageRef.current
    if (!queuedMessage) return

    if (sendMessageRef.current?.(queuedMessage.content, queuedMessage.options)) {
      pendingMessageRef.current = null
      setPendingMessage(null)
    } else if (!isConnected && ['error', 'closed'].includes(connectionStateRef.current)) {
      pendingMessageRef.current = null
      setDraft((currentDraft) => currentDraft || queuedMessage.content)
      setPendingMessage(null)
    }
  }, [])
  const handleRealtimeChange = useCallback((isOnline) => {
    setRealtimeOnline(isOnline)
    handleConnectionChange(isOnline)
  }, [handleConnectionChange, setRealtimeOnline])
  const {
    connectionState,
    messages,
    currentResponse,
    isStreaming,
    sendMessage,
    disconnect,
    appendLocalMessage,
    getSandboxCards,
    submitCardFreeze,
    submitTransfer,
  } = useChatStream(url, {
    enabled: sessionReady,
    sseUrl,
    onConnectionChange: handleRealtimeChange,
    onActivity: recordSessionActivity,
  })

  const isDark = colorMode === 'dark'
  const cardColor = isDark ? '#121721' : '#ffffff'
  const canvasColor = isDark ? '#0B0E14' : '#eef1f5'
  const textColor = isDark ? '#F1F5F9' : '#111111'
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.07)' : '#e5e7eb'
  const headerColor = isDark ? '#151B26' : cardColor
  const assistantBubbleColor = isDark ? '#1C2432' : '#f4f6f8'
  const userBubbleColor = isDark ? '#E2E8F0' : '#18181b'
  const userTextColor = isDark ? '#0F172A' : '#ffffff'

  useEffect(() => {
    const conversation = conversationRef.current
    if (conversation) conversation.scrollTop = conversation.scrollHeight
  }, [messages, currentResponse, isStreaming])

  useEffect(() => {
    sendMessageRef.current = sendMessage
  }, [sendMessage])

  useEffect(() => {
    connectionStateRef.current = connectionState
  }, [connectionState])

  const startSession = useCallback(() => {
    if (sessionReadyRef.current) return Promise.resolve(true)
    if (sessionStartRef.current) return sessionStartRef.current

    sessionStartRef.current = startSandboxSession().then(() => {
      sessionReadyRef.current = true
      setSessionReady(true)
      setSessionError('')
      const queuedMessage = pendingMessageRef.current
      if (queuedMessage && sendMessageRef.current?.(queuedMessage.content, queuedMessage.options)) {
        pendingMessageRef.current = null
        setPendingMessage(null)
      }
      return true
    }).catch((error) => {
      sessionReadyRef.current = false
      sessionStartRef.current = null
      setSessionError(error.message || 'Unable to start the chat session.')
      const queuedMessage = pendingMessageRef.current
      if (queuedMessage) {
        pendingMessageRef.current = null
        setPendingMessage(null)
        setDraft((currentDraft) => currentDraft || queuedMessage.content)
      }
      return false
    })

    return sessionStartRef.current
  }, [startSandboxSession])

  useEffect(() => {
    void startSession()
  }, [startSession])

  useEffect(() => {
    if (!sessionReady || !lastActivityAt || !idleTimeoutSeconds) return undefined

    expirationStartedRef.current = false
    const timer = window.setInterval(() => {
      const secondsLeft = Math.max(
        0,
        Math.ceil((lastActivityAt + idleTimeoutSeconds * 1000 - Date.now()) / 1000),
      )
      if (secondsLeft > 0 || expirationStartedRef.current) return

      expirationStartedRef.current = true
      sessionReadyRef.current = false
      setSessionReady(false)
      setSessionError(
        `Sandbox session expired after ${Math.ceil(idleTimeoutSeconds / 60)} minutes of inactivity. A new session will start when you send a message.`,
      )
      disconnect()

      const endingSession = endSandboxSession().catch((error) => {
        setSessionError(error.message || 'The expired sandbox session could not be closed.')
      }).finally(() => {
        sessionStartRef.current = null
        if (pendingMessageRef.current) void startSession()
      })
      sessionStartRef.current = endingSession
    }, 1000)

    return () => window.clearInterval(timer)
  }, [
    disconnect,
    endSandboxSession,
    idleTimeoutSeconds,
    lastActivityAt,
    sessionReady,
    startSession,
  ])

  const submitMessage = (content, options) => {
    const messageContent = content.trim()
    if (!messageContent || pendingMessageRef.current) return false
    if (!sessionReadyRef.current) {
      const queuedMessage = { content: messageContent, options }
      pendingMessageRef.current = queuedMessage
      setPendingMessage(queuedMessage)
      void startSession()
      return true
    }
    if (sendMessage(messageContent, options)) return true
    if (connectionState === 'connecting') {
      const queuedMessage = { content: messageContent, options }
      pendingMessageRef.current = queuedMessage
      setPendingMessage(queuedMessage)
      return true
    }
    return false
  }

  const handleCardFreezeRequest = async (requestText) => {
    if (!sessionReadyRef.current) {
      const startResult = await startSession()
      if (!sessionReadyRef.current && startResult === undefined) await startSession()
      if (!sessionReadyRef.current) {
        setDraft((currentDraft) => currentDraft || requestText)
        return
      }
    }

    recordSessionActivity()
    appendLocalMessage({ role: 'user', content: requestText.trim() })
    setCardLookupBusy(true)
    try {
      const cards = await getSandboxCards()
      const activeCards = cards.filter((card) => card.status === 'active')
      const frozenCards = cards.filter((card) => card.status === 'frozen')
      if (cards.length > 0 && activeCards.length === 0) {
        const content = frozenCards.length === cards.length
          ? cards.length === 1
            ? 'Your card is already frozen.'
            : cards.length === 2
              ? 'Both of your cards are already frozen.'
              : 'All of your cards are already frozen.'
          : 'No active cards are available to freeze.'
        appendLocalMessage({ role: 'assistant', content })
        return
      }

      const frozenCardNote = frozenCards.length
        ? ` ${frozenCards.length === 1 ? 'One other card is' : `${frozenCards.length} other cards are`} already frozen.`
        : ''
      appendLocalMessage({
        role: 'assistant',
        type: 'card_freeze',
        cardActionId: crypto.randomUUID(),
        content: activeCards.length
          ? `Choose an active card to freeze.${frozenCardNote} Standard verification is required.`
          : 'No cards are available for this sandbox user.',
        cards: activeCards,
      })
    } catch (error) {
      appendLocalMessage({
        role: 'assistant',
        content: error.message || 'Card information is currently unavailable.',
      })
    } finally {
      setCardLookupBusy(false)
    }
  }

  const handleSubmitCardFreeze = async (...args) => {
    recordSessionActivity()
    return submitCardFreeze(...args)
  }

  const handleSubmitTransfer = async (...args) => {
    recordSessionActivity()
    return submitTransfer(...args)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    if (isCardFreezeRequest(draft)) {
      const requestText = draft
      setDraft('')
      void handleCardFreezeRequest(requestText)
      return
    }
    if (submitMessage(draft)) setDraft('')
  }

  const handleComposerKeyDown = (event) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (draft.trim() && !isStreaming && !cardLookupBusy) {
      event.currentTarget.closest('form')?.requestSubmit()
    }
  }

  const handleAccountChoice = (account) => {
    submitMessage(`Check my ${account.label.toLowerCase()} balance`, {
      accountChoice: account.choice,
    })
  }

  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        px: 2,
        py: 2,
        bgcolor: canvasColor,
        color: textColor,
        transition: 'background-color 180ms ease, color 180ms ease',
      }}
    >
      <Paper
        elevation={3}
        sx={{
          width: '100%',
          maxWidth: 400,
          height: '88vh',
          maxHeight: 760,
          minHeight: 320,
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: 1,
          borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : dividerColor,
          borderRadius: 3,
          bgcolor: cardColor,
          color: textColor,
          boxShadow: isDark
            ? '0 20px 48px rgba(0, 0, 0, 0.45)'
            : '0 12px 32px rgba(0, 0, 0, 0.08)',
        }}
      >
        <Box
          component="header"
          sx={{
            minHeight: 60,
            px: 2,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: 1,
            borderColor: dividerColor,
            bgcolor: headerColor,
          }}
        >
          <Typography sx={{ fontWeight: 800, letterSpacing: 0.7, color: isDark ? '#F8FAFC' : textColor }}>
            ALBION BANK
          </Typography>
          <IconButton
            aria-label="Toggle dark mode"
            onClick={() => setColorMode((mode) => (mode === 'light' ? 'dark' : 'light'))}
            sx={{ color: textColor }}
          >
            <DarkModeOutlinedIcon />
          </IconButton>
        </Box>

        <Box
          ref={conversationRef}
          component="main"
          aria-label="Conversation"
          aria-live="polite"
          sx={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            px: 1.5,
            py: 2,
            bgcolor: cardColor,
          }}
        >
          <Stack spacing={1.5}>
            {sessionError ? (
              <Typography role="alert" sx={{ color: isDark ? '#ff8a80' : '#b3261e', fontSize: '0.85rem' }}>
                {sessionError}
              </Typography>
            ) : null}
            {messages.map((message, index) => {
              const isUser = message.role === 'user'
              const accounts = message.type === 'account_options' ? message.accounts ?? [] : []

              return (
                <Box
                  key={`${message.role}-${index}`}
                  sx={{
                    display: 'flex',
                    justifyContent: isUser ? 'flex-end' : 'flex-start',
                    alignItems: 'flex-end',
                    gap: 0.75,
                  }}
                >
                  {!isUser ? (
                    <Avatar
                      sx={{
                        width: 28,
                        height: 28,
                        bgcolor: isDark ? assistantBubbleColor : '#ffffff',
                        color: textColor,
                        border: 1,
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : dividerColor,
                      }}
                    >
                      <AccountBalanceWalletOutlinedIcon sx={{ fontSize: 16 }} />
                    </Avatar>
                  ) : null}
                  <Box
                    sx={{
                      maxWidth: '82%',
                      px: isUser ? 1.5 : 1.75,
                      py: isUser ? 1 : 1.25,
                      border: isUser ? 0 : 1,
                      borderColor: isUser ? 'transparent' : (isDark ? 'rgba(255, 255, 255, 0.06)' : dividerColor),
                      borderRadius: isUser ? '18px 18px 4px 18px' : '18px 18px 18px 4px',
                      bgcolor: isUser
                        ? userBubbleColor
                        : assistantBubbleColor,
                      color: isUser ? userTextColor : (isDark ? '#F1F5F9' : textColor),
                      overflowWrap: 'anywhere',
                    }}
                  >
                    {message.content ? (
                      <Typography sx={{ whiteSpace: 'pre-wrap', color: 'inherit', fontSize: '0.9rem' }}>
                        {message.content}
                      </Typography>
                    ) : null}
                    {accounts.length ? (
                      <Stack direction="row" useFlexGap spacing={0.75} sx={{ mt: message.content ? 1 : 0, flexWrap: 'wrap' }}>
                        {accounts.map((account) => (
                          <Button
                            key={account.choice}
                            variant="outlined"
                            disabled={isStreaming || message.accountChoiceSubmitted}
                            onClick={() => handleAccountChoice(account)}
                            sx={{
                              minHeight: 36,
                              px: 1.5,
                              borderRadius: 999,
                              borderColor: isDark ? 'rgba(255, 255, 255, 0.28)' : dividerColor,
                              color: textColor,
                              textTransform: 'none',
                              '&:hover': {
                                borderColor: isDark ? 'rgba(255, 255, 255, 0.28)' : dividerColor,
                                bgcolor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(17, 17, 17, 0.04)',
                              },
                              '&.MuiButton-outlined.Mui-disabled': {
                                color: isDark ? '#f5f5f5' : '#52525b',
                                borderColor: isDark ? 'rgba(255, 255, 255, 0.28)' : '#a1a1aa',
                                opacity: 1,
                              },
                            }}
                          >
                            {account.label}
                          </Button>
                        ))}
                      </Stack>
                    ) : null}
                      {message.type === 'transfer' ? (
                        <>
                          {message.transfer ? (
                            <Typography sx={{ mt: 1, whiteSpace: 'pre-wrap', fontSize: '0.85rem' }}>
                              {message.transfer.amount} {message.transfer.currency} from {message.transfer.source_account} to {message.transfer.recipient}
                            </Typography>
                          ) : null}
                          <TransferActions
                            message={message}
                            onSubmitTransfer={handleSubmitTransfer}
                          />
                        </>
                      ) : null}
                      {message.type === 'card_freeze' ? (
                        <CardFreezeActions
                          message={message}
                          onSubmitCardFreeze={handleSubmitCardFreeze}
                          isDark={isDark}
                        />
                      ) : null}
                  </Box>
                </Box>
              )
            })}
            {pendingMessage ? (
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Box
                  sx={{
                    maxWidth: '82%',
                    px: 1.5,
                    py: 1,
                    borderRadius: '18px 18px 4px 18px',
                    bgcolor: userBubbleColor,
                    color: userTextColor,
                    overflowWrap: 'anywhere',
                  }}
                >
                  <Typography sx={{ whiteSpace: 'pre-wrap', color: 'inherit', fontSize: '0.9rem' }}>
                    {pendingMessage.content}
                  </Typography>
                </Box>
              </Box>
            ) : null}
            {currentResponse ? (
              <Box sx={{ display: 'flex', justifyContent: 'flex-start', alignItems: 'flex-end', gap: 0.75 }}>
                <Avatar
                  sx={{
                    width: 28,
                    height: 28,
                    bgcolor: assistantBubbleColor,
                    color: textColor,
                    border: 1,
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : dividerColor,
                  }}
                >
                  <AccountBalanceWalletOutlinedIcon sx={{ fontSize: 16 }} />
                </Avatar>
                <Box
                  sx={{
                    maxWidth: '82%',
                    px: 1.75,
                    py: 1.25,
                    border: 1,
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : dividerColor,
                    borderRadius: '18px 18px 18px 4px',
                    bgcolor: assistantBubbleColor,
                    color: isDark ? '#F1F5F9' : textColor,
                    overflowWrap: 'anywhere',
                  }}
                >
                  <Typography sx={{ whiteSpace: 'pre-wrap', color: 'inherit', fontSize: '0.9rem' }}>
                    {currentResponse}
                  </Typography>
                </Box>
              </Box>
            ) : null}
            {isStreaming && !currentResponse ? (
              <Box sx={{ display: 'flex', alignItems: 'flex-end', gap: 0.75 }}>
                <Avatar
                  sx={{
                    width: 28,
                    height: 28,
                    bgcolor: assistantBubbleColor,
                    color: textColor,
                    border: 1,
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : dividerColor,
                  }}
                >
                  <AccountBalanceWalletOutlinedIcon sx={{ fontSize: 16 }} />
                </Avatar>
                <Box
                  aria-hidden="true"
                  sx={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 0.5,
                    minHeight: 38,
                    px: 1.75,
                    py: 1.25,
                    border: 1,
                    borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : dividerColor,
                    borderRadius: '18px 18px 18px 4px',
                    bgcolor: assistantBubbleColor,
                    color: isDark ? '#F1F5F9' : textColor,
                    '@keyframes v2Typing': {
                      '0%, 60%, 100%': { opacity: 0.35, transform: 'translateY(0)' },
                      '30%': { opacity: 1, transform: 'translateY(-3px)' },
                    },
                    '& span': {
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      bgcolor: 'currentColor',
                      animation: 'v2Typing 1.1s ease-in-out infinite',
                      '&:nth-of-type(2)': { animationDelay: '0.15s' },
                      '&:nth-of-type(3)': { animationDelay: '0.3s' },
                    },
                  }}
                >
                  <Box component="span" />
                  <Box component="span" />
                  <Box component="span" />
                </Box>
              </Box>
            ) : null}
          </Stack>
        </Box>

        <Box
          component="form"
          onSubmit={handleSubmit}
          sx={{
            px: 1.5,
            py: 1.25,
            borderTop: 1,
            borderColor: dividerColor,
            bgcolor: isDark ? '#151B26' : cardColor,
          }}
        >
          <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-end' }}>
            <TextField
              fullWidth
              multiline
              maxRows={4}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleComposerKeyDown}
              disabled={sessionReady && (isStreaming || cardLookupBusy)}
              placeholder="Type your question"
              slotProps={{ htmlInput: { 'aria-label': 'Message' } }}
              sx={{
                '& .MuiOutlinedInput-root': {
                  bgcolor: isDark ? '#0E131B' : canvasColor,
                  color: textColor,
                  borderRadius: 2,
                },
                '& .MuiOutlinedInput-notchedOutline': {
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : dividerColor,
                },
                '& .MuiOutlinedInput-root.Mui-focused .MuiOutlinedInput-notchedOutline': {
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.22)' : undefined,
                },
                '& .MuiInputBase-input::placeholder, & .MuiInputBase-inputMultiline::placeholder': {
                  color: isDark ? '#94A3B8' : undefined,
                  opacity: isDark ? 1 : undefined,
                },
              }}
            />
            <IconButton
              type="submit"
              disabled={!draft.trim() || isStreaming || cardLookupBusy || Boolean(pendingMessage)}
              aria-label="Send message"
              sx={{
                width: 44,
                height: 44,
                flexShrink: 0,
                color: isDark ? '#F8FAFC' : '#ffffff',
                bgcolor: isDark ? '#334155' : '#18181b',
                '&:hover': { bgcolor: isDark ? '#3F4F63' : '#27272a' },
                '&.Mui-disabled': {
                  color: isDark ? '#666666' : '#a1a1aa',
                  bgcolor: isDark ? '#334155' : '#e4e4e7',
                },
              }}
            >
              {isStreaming || cardLookupBusy
                ? <CircularProgress size={18} color="inherit" aria-label="Sending message" />
                : <ArrowForwardIcon />}
            </IconButton>
          </Stack>
        </Box>
      </Paper>
    </Box>
  )
}
