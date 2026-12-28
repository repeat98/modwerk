import App from './App'
import { CommunityProvider } from './community/CommunityContext'
import { PublicAudioPreviews } from './components/PublicAudioPreviews'

export default function Workspace() {
  return <CommunityProvider><PublicAudioPreviews><App /></PublicAudioPreviews></CommunityProvider>
}
