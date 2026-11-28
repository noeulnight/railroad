import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@/app/styles/index.css'
import App from '@/app/App'
import { ThemeProvider } from '@/app/model/theme'
import { QueryProvider } from '@/app/providers/QueryProvider'
import { TrainDashboardProvider } from '@/entities/train/model/TrainDashboardProvider'
import { TrainFilterProvider } from '@/pages/live-map/model/trainFilter'
import { TrainSelectionProvider } from '@/pages/live-map/model/trainSelection'

try {
  if (typeof globalThis.devicePixelRatio !== 'number') {
    Object.defineProperty(globalThis, 'devicePixelRatio', {
      value: 1,
      configurable: true,
      writable: true,
    })
  }
} catch {
  // Ignore if host environment disallows defining devicePixelRatio.
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryProvider>
      <ThemeProvider>
        <TrainDashboardProvider>
          <BrowserRouter>
            <TrainFilterProvider>
              <TrainSelectionProvider>
                <App />
              </TrainSelectionProvider>
            </TrainFilterProvider>
          </BrowserRouter>
        </TrainDashboardProvider>
      </ThemeProvider>
    </QueryProvider>
  </StrictMode>,
)
