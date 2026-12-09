import { useState, useEffect } from 'react';
import aspireLogo from '/Aspire.png';

interface WeatherForecast {
  date: string;
  temperatureC: number;
  temperatureF: number;
  summary: string;
}

const accentGradient =
  'bg-gradient-to-br from-[var(--accent-gradient-start)] to-[var(--accent-gradient-end)]';

function App() {
  const [weatherData, setWeatherData] = useState<WeatherForecast[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [useCelsius, setUseCelsius] = useState(false);

  const fetchWeatherForecast = async () => {
    setLoading(true);
    setError(null);

    try {
      const response = await fetch('/api/weatherforecast');

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data: WeatherForecast[] = await response.json();
      setWeatherData(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch weather data');
      console.error('Error fetching weather forecast:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWeatherForecast();
  }, []);

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
  };

  const toggleOptionClasses = (pressed: boolean) =>
    [
      'relative flex h-10 min-w-12 items-center justify-center rounded-md border-none px-4',
      'text-sm font-semibold transition-all duration-300',
      pressed
        ? `${accentGradient} text-white shadow-[0_2px_8px_rgba(102,126,234,0.3)]`
        : 'bg-transparent text-[var(--text-secondary)] hover:bg-white/5 hover:text-[var(--text-primary)] [@media(prefers-color-scheme:light)]:hover:bg-[rgba(102,126,234,0.1)]',
      'focus-visible:z-10 focus-visible:outline-3 focus-visible:outline-[var(--focus-color)] focus-visible:outline-offset-2'
    ].join(' ');

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-hidden bg-gradient-to-br from-[var(--bg-gradient-start)] to-[var(--bg-gradient-end)] text-[var(--text-primary)]">
      <header className="animate-fade-in-down px-8 pt-10 pb-6 text-center">
        <a
          href="https://aspire.dev"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Visit Aspire website (opens in new tab)"
          className="inline-block rounded-lg focus-visible:outline-3 focus-visible:outline-[var(--accent-gradient-end)] focus-visible:outline-offset-8"
        >
          <img
            src={aspireLogo}
            className="h-20 w-auto transition-[transform,filter] duration-300 drop-shadow-[0_4px_8px_rgba(0,0,0,0.2)] hover:scale-110 hover:rotate-5 hover:drop-shadow-[0_8px_16px_rgba(0,0,0,0.3)]"
            alt="Aspire logo"
          />
        </a>
        <h1 className="mt-5 mb-2 bg-gradient-to-br from-[var(--text-primary)] to-[var(--text-secondary)] bg-clip-text text-[2.75rem] font-bold tracking-[-0.02em] text-transparent">
          Aspire Starter
        </h1>
        <p className="m-0 text-[1.05rem] font-light text-[var(--text-tertiary)]">
          Modern distributed application development
        </p>
      </header>

      <main className="mx-auto flex w-full max-w-[1400px] flex-1 items-center justify-center px-8 pb-8 max-lg:p-4">
        <section
          className="animate-fade-in-up w-full max-w-[1200px] flex-1 [animation-delay:0.1s]"
          aria-labelledby="weather-heading"
        >
          <div className="flex animate-fade-in-up flex-col gap-4 rounded-2xl border border-[var(--weather-card-border)] bg-[var(--card-bg)] p-5 px-6 text-[var(--text-primary)] shadow-[0_8px_32px_rgba(0,0,0,0.1)] backdrop-blur-[10px]">
            <div className="mb-0 flex flex-wrap items-start justify-between gap-4">
              <h2 id="weather-heading" className="m-0 text-xl font-semibold text-[var(--section-title-color)]">
                Weather Forecast
              </h2>
              <div className="flex items-center gap-3">
                <fieldset
                  aria-label="Temperature unit selection"
                  className="m-0 flex min-w-0 gap-1 rounded-lg border border-[var(--weather-card-border)] bg-white/10 p-1 [@media(prefers-color-scheme:light)]:bg-[rgba(102,126,234,0.08)]"
                >
                  <legend className="sr-only p-0">Temperature unit</legend>
                  <button
                    className={toggleOptionClasses(!useCelsius)}
                    onClick={() => setUseCelsius(false)}
                    aria-pressed={!useCelsius}
                    type="button"
                  >
                    <span aria-hidden="true">°F</span>
                    <span className="sr-only">Fahrenheit</span>
                  </button>
                  <button
                    className={toggleOptionClasses(useCelsius)}
                    onClick={() => setUseCelsius(true)}
                    aria-pressed={useCelsius}
                    type="button"
                  >
                    <span aria-hidden="true">°C</span>
                    <span className="sr-only">Celsius</span>
                  </button>
                </fieldset>
                <button
                  className="flex h-12 min-w-[140px] items-center justify-center gap-2 whitespace-nowrap rounded-lg border-none bg-gradient-to-br from-[var(--accent-gradient-start)] to-[var(--accent-gradient-end)] px-6 text-sm font-semibold text-white shadow-[0_2px_8px_rgba(102,126,234,0.3)] transition-[transform,box-shadow,opacity] duration-300 hover:not-disabled:-translate-y-px hover:not-disabled:shadow-[0_4px_12px_rgba(102,126,234,0.4)] disabled:cursor-not-allowed disabled:opacity-60 disabled:transform-none focus-visible:outline-3 focus-visible:outline-[var(--focus-color)] focus-visible:outline-offset-[3px]"
                  onClick={fetchWeatherForecast}
                  disabled={loading}
                  aria-label={loading ? 'Loading weather forecast' : 'Refresh weather forecast'}
                  type="button"
                >
                  <svg
                    className={`transition-transform duration-300 ${loading ? 'animate-spin' : ''}`}
                    width="20"
                    height="20"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
                  </svg>
                  <span>{loading ? 'Loading...' : 'Refresh'}</span>
                </button>
              </div>
            </div>

            {error && (
              <div
                className="my-4 flex animate-slide-in items-center gap-3 rounded-lg border-l-4 border-[var(--error-border)] bg-[var(--error-bg)] p-4 text-[var(--error-text)]"
                role="alert"
                aria-live="polite"
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" y1="8" x2="12" y2="12" />
                  <line x1="12" y1="16" x2="12.01" y2="16" />
                </svg>
                <span>{error}</span>
              </div>
            )}

            {loading && weatherData.length === 0 && (
              <div
                className="mt-4 flex flex-col gap-4"
                role="status"
                aria-live="polite"
                aria-label="Loading weather data"
              >
                {[...Array(5)].map((_, i) => (
                  <div
                    key={i}
                    aria-hidden="true"
                    className="h-20 animate-shimmer rounded-lg bg-[linear-gradient(90deg,var(--skeleton-bg-1)_25%,var(--skeleton-bg-2)_50%,var(--skeleton-bg-1)_75%)] bg-[length:200%_100%]"
                  />
                ))}
                <span className="sr-only">Loading weather forecast data...</span>
              </div>
            )}

            {weatherData.length > 0 && (
              <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-4">
                {weatherData.map((forecast, index) => (
                  <article
                    key={index}
                    aria-label={`Weather for ${formatDate(forecast.date)}`}
                    className="flex min-h-[var(--tile-min-height)] flex-col gap-3 rounded-xl border border-[var(--weather-card-border)] bg-[var(--weather-card-bg)] p-5 backdrop-blur-[10px] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_4px_16px_rgba(0,0,0,0.2)] focus-within:outline-2 focus-within:outline-[var(--focus-color)] focus-within:outline-offset-2"
                  >
                    <h3 className="m-0 text-sm font-semibold tracking-[0.05em] text-[var(--date-color)] uppercase">
                      <time dateTime={forecast.date}>{formatDate(forecast.date)}</time>
                    </h3>
                    <p className="m-0 min-h-6 text-lg font-medium text-[var(--summary-color)]">
                      {forecast.summary}
                    </p>
                    <div
                      className="mt-2 flex items-center justify-center gap-3 border-t border-[var(--weather-card-border)] pt-3"
                      aria-label={`Temperature: ${useCelsius ? forecast.temperatureC : forecast.temperatureF} degrees ${useCelsius ? 'Celsius' : 'Fahrenheit'}`}
                    >
                      <div className="flex w-full flex-col items-center">
                        <span className={`${accentGradient} bg-clip-text text-2xl font-bold text-transparent`} aria-hidden="true">
                          {useCelsius ? forecast.temperatureC : forecast.temperatureF}°
                        </span>
                        <span className="mt-0.5 text-xs text-[var(--temp-unit-color)]" aria-hidden="true">
                          {useCelsius ? 'Celsius' : 'Fahrenheit'}
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="bg-black/20 p-6 text-center backdrop-blur-[10px]">
        <nav aria-label="Footer navigation" className="flex items-center justify-center gap-6">
          <a
            href="https://aspire.dev"
            target="_blank"
            rel="noopener noreferrer"
            className="border-b-2 border-transparent pb-0.5 text-sm font-medium text-[var(--text-secondary)] no-underline transition-colors duration-300 hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] focus-visible:rounded focus-visible:outline-3 focus-visible:outline-[var(--focus-color)] focus-visible:outline-offset-4"
          >
            Learn more about Aspire<span className="sr-only"> (opens in new tab)</span>
          </a>
          <a
            href="https://github.com/microsoft/aspire"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded focus-visible:outline-3 focus-visible:outline-[var(--focus-color)] focus-visible:outline-offset-4"
            aria-label="View Aspire on GitHub (opens in new tab)"
          >
            <img
              src="/github.svg"
              alt=""
              width="24"
              height="24"
              aria-hidden="true"
              className="transition-transform duration-300 hover:scale-110"
            />
            <span className="sr-only">GitHub</span>
          </a>
        </nav>
      </footer>
    </div>
  );
}

export default App;
