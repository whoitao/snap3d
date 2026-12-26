package auth

import (
	"sync"
	"time"
)

const (
	LoginRateLimit = 5
	LoginWindow    = 15 * time.Minute
	APIRateLimit   = 120
	APIWindow      = time.Minute
)

type Decision struct {
	Allowed           bool
	Remaining         int
	RetryAfterSeconds int
}

type bucket struct {
	count   int
	resetAt time.Time
}

// RateLimiter 是进程内固定窗口限流，行为与 Node FixedWindowRateLimiter 一致。
type RateLimiter struct {
	mu      sync.Mutex
	limit   int
	window  time.Duration
	now     func() time.Time
	buckets map[string]*bucket
}

func NewRateLimiter(limit int, window time.Duration, now func() time.Time) *RateLimiter {
	if now == nil {
		now = time.Now
	}
	return &RateLimiter{
		limit:   limit,
		window:  window,
		now:     now,
		buckets: make(map[string]*bucket),
	}
}

func NewLoginRateLimiter(now func() time.Time) *RateLimiter {
	return NewRateLimiter(LoginRateLimit, LoginWindow, now)
}

func NewAPIRateLimiter(now func() time.Time) *RateLimiter {
	return NewRateLimiter(APIRateLimit, APIWindow, now)
}

func (l *RateLimiter) Consume(key string) Decision {
	l.mu.Lock()
	defer l.mu.Unlock()

	current := l.now()
	existing, ok := l.buckets[key]
	if !ok || !existing.resetAt.After(current) {
		l.buckets[key] = &bucket{count: 1, resetAt: current.Add(l.window)}
		l.sweep(current)
		return Decision{Allowed: true, Remaining: l.limit - 1}
	}
	if existing.count >= l.limit {
		return Decision{
			Allowed:           false,
			Remaining:         0,
			RetryAfterSeconds: max(1, int((existing.resetAt.Sub(current)+time.Second-1)/time.Second)),
		}
	}
	existing.count++
	return Decision{Allowed: true, Remaining: l.limit - existing.count}
}

func (l *RateLimiter) Reset(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.buckets, key)
}

func (l *RateLimiter) sweep(current time.Time) {
	if len(l.buckets) < 5000 {
		return
	}
	for key, item := range l.buckets {
		if !item.resetAt.After(current) {
			delete(l.buckets, key)
		}
	}
}
