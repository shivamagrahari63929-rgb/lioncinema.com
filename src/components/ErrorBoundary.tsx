import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#080808] text-white flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#151515] border border-white/10 rounded-xl p-8 space-y-4">
            <h1 className="text-xl font-bold text-white">Playback & Session Recovery</h1>
            <p className="text-sm text-[#A8A8A8] leading-relaxed">
              LIONCINEMA encountered an issue loading this view. You can reload the interface or return to the homepage.
            </p>
            <pre className="text-xs font-mono bg-[#080808] border border-white/10 rounded-lg p-3 overflow-auto max-h-40 text-red-400">
              {this.state.message}
            </pre>
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 bg-[#E50914] hover:bg-[#c80710] text-white text-sm font-medium rounded-md transition-colors whitespace-nowrap"
              >
                Reload LIONCINEMA
              </button>
              <button
                type="button"
                onClick={() => {
                  window.location.hash = '';
                  this.setState({ hasError: false, message: '' });
                }}
                className="px-4 py-2 bg-[#1C1C1C] hover:bg-white/10 text-white text-sm font-medium rounded-md border border-white/10 transition-colors whitespace-nowrap"
              >
                Return Home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
