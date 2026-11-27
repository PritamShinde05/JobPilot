interface NotFoundScreenProps {
  navigate: (path: string) => void;
  isAuthed: boolean;
}

export function NotFoundScreen({ navigate, isAuthed }: NotFoundScreenProps) {
  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 text-center space-y-4">
      <div className="font-mono-tabular text-sm font-semibold text-slate-400">404</div>
      <h1 className="font-display font-bold text-2xl text-slate-900">Page not found</h1>
      <p className="text-sm text-slate-600 max-w-md">
        The route you requested does not exist or may have moved.
      </p>
      <button
        type="button"
        onClick={() => navigate(isAuthed ? '/dashboard' : '/')}
        className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
      >
        {isAuthed ? 'Return to Dashboard' : 'Return to Home'}
      </button>
    </div>
  );
}
