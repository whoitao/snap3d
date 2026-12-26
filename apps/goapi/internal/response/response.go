package response

import (
	"net/http"
	"time"
)

const (
	SuccessCode    = 0
	SuccessMessage = "success"

	CodeValidationFailed    = 40001
	CodeUnauthorized        = 40100
	CodeForbidden           = 40300
	CodeNotFound            = 40400
	CodeInvalidState        = 40900
	CodeRevisionMismatch    = 40904
	CodeSceneShrinkBlocked  = 40905
	CodeUpgradeRequired     = 40906
	CodeShareRevoked        = 41000
	CodeSceneTooLarge       = 41300
	CodeUnsupportedFormat   = 41500
	CodeQuotaExceeded       = 42200
	CodeSceneBudgetExceeded = 42201
	CodeRateLimited         = 42900
	CodeInternalError       = 50000
	CodeExportFailed        = 50001
)

// AllErrorCodes 与 packages/shared/src/errors.ts 保持一致，供契约测试枚举。
var AllErrorCodes = []int{
	CodeValidationFailed,
	CodeUnauthorized,
	CodeForbidden,
	CodeNotFound,
	CodeInvalidState,
	CodeRevisionMismatch,
	CodeSceneShrinkBlocked,
	CodeUpgradeRequired,
	CodeShareRevoked,
	CodeSceneTooLarge,
	CodeUnsupportedFormat,
	CodeQuotaExceeded,
	CodeSceneBudgetExceeded,
	CodeRateLimited,
	CodeInternalError,
	CodeExportFailed,
}

func StatusForCode(code int) int {
	switch code {
	case CodeValidationFailed:
		return http.StatusBadRequest
	case CodeUnauthorized:
		return http.StatusUnauthorized
	case CodeForbidden:
		return http.StatusForbidden
	case CodeNotFound:
		return http.StatusNotFound
	case CodeInvalidState, CodeRevisionMismatch, CodeSceneShrinkBlocked, CodeUpgradeRequired:
		return http.StatusConflict
	case CodeShareRevoked:
		return http.StatusGone
	case CodeSceneTooLarge:
		return http.StatusRequestEntityTooLarge
	case CodeUnsupportedFormat:
		return http.StatusUnsupportedMediaType
	case CodeQuotaExceeded, CodeSceneBudgetExceeded:
		return http.StatusUnprocessableEntity
	case CodeRateLimited:
		return http.StatusTooManyRequests
	case CodeInternalError, CodeExportFailed:
		return http.StatusInternalServerError
	default:
		return http.StatusInternalServerError
	}
}

// Success 的四个顶层字段与 @snap3d/shared 的成功信封一致。
type Success struct {
	Code      int    `json:"code"`
	Message   string `json:"message"`
	Data      any    `json:"data"`
	Timestamp int64  `json:"timestamp"`
}

// FailureData 保留字段错误与 Scene 预算错误的位置。
type FailureData struct {
	Fields map[string]string `json:"fields"`
	Budget any               `json:"budget,omitempty"`
}

type Failure struct {
	Code      int          `json:"code"`
	Message   string       `json:"message"`
	Data      *FailureData `json:"data"`
	Timestamp int64        `json:"timestamp"`
}

func OK(data any) Success {
	return OKAt(data, time.Now())
}

func OKAt(data any, now time.Time) Success {
	return Success{
		Code:      SuccessCode,
		Message:   SuccessMessage,
		Data:      data,
		Timestamp: now.UnixMilli(),
	}
}

func Fail(code int, message string, data *FailureData) Failure {
	return FailAt(code, message, data, time.Now())
}

func FailAt(code int, message string, data *FailureData, now time.Time) Failure {
	return Failure{
		Code:      code,
		Message:   message,
		Data:      data,
		Timestamp: now.UnixMilli(),
	}
}

func LocalizedFail(code int, acceptLanguage string, data *FailureData) Failure {
	return LocalizedFailAt(code, acceptLanguage, data, time.Now())
}

func LocalizedFailAt(code int, acceptLanguage string, data *FailureData, now time.Time) Failure {
	return FailAt(code, LocalizedError(code, acceptLanguage), data, now)
}
