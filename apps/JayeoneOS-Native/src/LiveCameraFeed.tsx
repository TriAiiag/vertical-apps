import { Camera as CameraIcon, UploadCloud, Crosshair, Droplet, Bug, Scissors, Wheat, AlertTriangle, MessageSquare, Book } from 'lucide-react';
import { ResultPanel } from './components/ResultPanel';
import { SCOUTING_LOCALES } from '@jayeone/shared-logic';
import { DiagnosticHUD } from './components/DiagnosticHUD';
import { VaultViewer } from './components/VaultViewer';
import { WisdomEncyclopedia } from './components/WisdomEncyclopedia';
import { SecondaryInspection } from './components/SecondaryInspection';
import { ListingPortal } from './components/ListingPortal';
import { useLiveCamera } from './hooks/useLiveCamera';
import { useNetworkSync } from './hooks/useNetworkSync';

export default function LiveCameraFeed() {
    const { state, actions } = useLiveCamera();
    const {
        hasPermission, ghostImage, currentLanguage, captureMode, isRecordingVideo, currentCrop,
        selectedAction, appMode, showListingPortal, listingPrice, listingQuantity, listingNotes, listingUnit, isVaultOpen, isWisdomOpen,
        vaultContents, selectedPpe, isSecondaryOpen, secondaryQuestions, secondaryAnswers,
        pendingItem, captureStep, capturedImages, videoCountdown, resultPanel
    } = state;

    const {
        setCurrentLanguage, setCaptureMode, setCurrentCrop, setSelectedAction, setAppMode,
        setShowListingPortal, setListingPrice, setListingQuantity, setListingNotes, setListingUnit, setIsVaultOpen, setIsWisdomOpen, setSelectedPpe,
        setIsSecondaryOpen, setSecondaryAnswers, handleCapture, toggleVideoCapture, handleListProduct,
        handleListFromVault, handleAnalysis, handleVaultSync, handleClearSynced, setResultPanel
    } = actions;

    useNetworkSync({ 
        onReconnect: handleVaultSync, 
        hasPendingItems: vaultContents.length > 0 
    });

    const INSTRUCTIONS = SCOUTING_LOCALES[currentLanguage]?.instructions || SCOUTING_LOCALES['en-IN'].instructions;

    return (
        <div className="relative h-screen w-full bg-black overflow-hidden font-sans">

            {/* --- HUD LAYER: The Ghost Overlay --- */}
            {ghostImage && (
                <div
                    className="absolute inset-0 pointer-events-none opacity-30 z-10"
                    style={{
                        backgroundImage: `url(${ghostImage})`,
                        backgroundSize: 'cover',
                        backgroundPosition: 'center',
                        mixBlendMode: 'screen'
                    }}
                />
            )}

            <DiagnosticHUD 
                currentCrop={currentCrop}
                setCurrentCrop={setCurrentCrop}
                currentLanguage={currentLanguage}
                setCurrentLanguage={setCurrentLanguage}
                selectedPpe={selectedPpe}
                setSelectedPpe={setSelectedPpe}
                appMode={appMode}
                setAppMode={setAppMode}
                hasPermission={hasPermission}
                isVaultActive={ghostImage !== null}
                isOffline={!navigator.onLine}
            />

            {/* --- MAIN FEED (Placeholder for Capacitor Native View) --- */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                <div className="relative w-64 h-64 border-2 border-white/20 rounded-3xl flex items-center justify-center">
                    <Crosshair size={40} className="text-white/50 transition-colors duration-300" />
                    <div className="absolute -bottom-8 text-white/50 text-xs font-mono">Level Phone</div>
                </div>
            </div>

            {/* --- QUICK ACTION BUTTONS --- */}
            <div className="absolute bottom-36 left-0 w-full z-25 flex justify-center px-4">
                <div className="flex gap-2 overflow-x-auto py-2 px-2 bg-black/60 backdrop-blur-xl rounded-2xl border border-white/10 shadow-2xl">
                    {[
                        { label: "💧 Watered", icon: Droplet, color: "text-blue-400" },
                        { label: "🌿 Sprayed", icon: Bug, color: "text-green-400" },
                        { label: "✂️ Pruned", icon: Scissors, color: "text-yellow-400" },
                        { label: "🌾 Harvested", icon: Wheat, color: "text-amber-400" },
                        { label: "🐛 Problem", icon: AlertTriangle, color: "text-red-400" },
                        { label: "📝 Note", icon: MessageSquare, color: "text-purple-400" },
                    ].map(action => (
                        <button
                            key={action.label}
                            onClick={() => setSelectedAction(action.label)}
                            className={`flex flex-col items-center gap-1 px-3 py-2 rounded-xl text-[10px] font-bold tracking-wider uppercase transition-all whitespace-nowrap ${selectedAction === action.label
                                ? `bg-white/10 border border-white/20 ${action.color} shadow-lg scale-105`
                                : "text-white/40 hover:text-white/70 border border-transparent"
                                }`}
                        >
                            <action.icon size={18} />
                            {action.label.split(' ')[1]}
                        </button>
                    ))}
                </div>
            </div>

            {/* --- GUIDED CAPTURE OVERLAY --- */}
            {captureStep > 0 && captureStep <= 4 && (
                <div className="absolute inset-0 bg-black/60 z-30 flex flex-col items-center justify-center p-6 text-center">
                    <div className="bg-green-500/20 border-2 border-green-500/50 rounded-3xl p-8 backdrop-blur-xl animate-in zoom-in duration-300">
                        <div className="w-16 h-16 rounded-2xl bg-green-500 flex items-center justify-center text-black font-black text-2xl mb-6 mx-auto">
                            {captureStep}
                        </div>
                        <h2 className="text-white text-xl font-bold mb-2 tracking-tight">
                            {INSTRUCTIONS[captureStep]}
                        </h2>
                        <p className="text-green-400 text-[10px] font-black uppercase tracking-[0.2em]">
                            Step {captureStep} of 4 • Photo Guided Path
                        </p>
                        <div className="flex gap-2 mt-8 justify-center">
                            {[1, 2, 3, 4].map(s => (
                                <div key={s} className={`w-12 h-1.5 rounded-full ${s <= capturedImages.length ? 'bg-green-500' : 'bg-white/10'}`} />
                            ))}
                        </div>
                    </div>
                </div>
            )}

            {isRecordingVideo && (
                <div className="absolute inset-0 bg-black/40 z-30 flex flex-col items-center justify-end pb-48">
                    <div className="bg-red-500 text-white font-black text-4xl p-6 rounded-full border-4 border-white/20 animate-pulse shadow-[0_0_50px_rgba(239,68,68,0.5)]">
                        {videoCountdown}s
                    </div>
                    <p className="text-white text-xs font-bold mt-4 uppercase tracking-widest">Recording Diagnostic Video...</p>
                </div>
            )}

            <div className="absolute bottom-0 left-0 w-full h-32 bg-gradient-to-t from-black to-transparent z-20 flex justify-center items-center pb-8 gap-8">
                <button
                    onClick={() => setIsVaultOpen(true)}
                    className="w-12 h-12 rounded-full border border-white/30 bg-black/50 flex items-center justify-center hover:bg-white/20 transition-all shadow-[0_0_10px_rgba(255,255,255,0.2)]"
                >
                    <UploadCloud className="text-white" size={20} />
                    {vaultContents.length > 0 && (
                        <span className="absolute -top-1 -right-1 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">
                            {vaultContents.length}
                        </span>
                    )}
                </button>

                <button
                    onClick={() => setIsWisdomOpen(true)}
                    className="w-12 h-12 rounded-full border border-white/30 bg-emerald-500/10 flex items-center justify-center hover:bg-emerald-500/20 transition-all shadow-[0_0_10px_rgba(16,185,129,0.2)]"
                >
                    <Book className="text-emerald-400" size={20} />
                </button>

                <button
                    onClick={() => setCaptureMode(captureMode === 'photo' ? 'video' : 'photo')}
                    className="w-12 h-12 rounded-full border border-white/30 bg-black/50 flex flex-col items-center justify-center hover:bg-white/20 transition-all text-[8px] font-bold text-white tracking-widest uppercase"
                >
                    {captureMode === 'photo' ? <CameraIcon size={16} /> : <div className="w-4 h-4 bg-red-500 rounded-sm"></div>}
                    {captureMode}
                </button>

                <button
                    onClick={() => captureMode === 'photo' ? handleCapture() : toggleVideoCapture()}
                    className={`w-20 h-20 rounded-full border-4 ${captureMode === 'photo' ? 'border-green-500 shadow-[0_0_20px_rgba(46,204,113,0.5)]' : 'border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.5)]'} bg-black flex items-center justify-center active:scale-95 transition-all outline-none`}
                >
                    <div className={`w-16 h-16 rounded-full ${captureMode === 'photo' ? 'bg-green-500/20' : (isRecordingVideo ? 'bg-red-500 animate-pulse' : 'bg-red-500/50')} backdrop-blur-sm transition-colors duration-300`}></div>
                </button>

                <button
                    className="w-12 h-12 rounded-full border border-white/30 bg-black/50 flex items-center justify-center opacity-50 cursor-not-allowed"
                >
                    <CameraIcon className="text-white" size={20} />
                </button>
            </div>

            <SecondaryInspection 
                isOpen={isSecondaryOpen}
                onClose={() => {
                    setIsSecondaryOpen(false);
                    setSecondaryAnswers({});
                }}
                questions={secondaryQuestions}
                answers={secondaryAnswers}
                setAnswers={setSecondaryAnswers}
                onSubmit={handleAnalysis}
                pendingItem={pendingItem}
            />

            <VaultViewer 
                isOpen={isVaultOpen}
                onClose={() => setIsVaultOpen(false)}
                vaultContents={vaultContents}
                onSync={handleVaultSync}
                onClearSynced={handleClearSynced}
                onAnalyze={handleAnalysis}
                onListFromVault={handleListFromVault}
            />

            <WisdomEncyclopedia 
                isOpen={isWisdomOpen}
                onClose={() => setIsWisdomOpen(false)}
            />

            <ResultPanel
                {...resultPanel}
                onClose={() => setResultPanel(prev => ({ ...prev, isVisible: false }))}
            />

            <ListingPortal 
                isVisible={showListingPortal}
                onClose={() => setShowListingPortal(false)}
                currentCrop={currentCrop}
                listingPrice={listingPrice}
                setListingPrice={setListingPrice}
                listingQuantity={listingQuantity}
                setListingQuantity={setListingQuantity}
                listingNotes={listingNotes}
                setListingNotes={setListingNotes}
                listingUnit={listingUnit}
                setListingUnit={setListingUnit}
                onPublish={handleListProduct}
            />
        </div>
    );
}
