package public

import (
	"math"
	"net/url"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"unicode/utf16"
)

var uuidPattern = regexp.MustCompile(`(?i)^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

func ParseLibraryQuery(values url.Values) (LibraryQuery, string) {
	query := LibraryQuery{Limit: 100}
	query.ProjectTypeID = values.Get("projectTypeId")
	if query.ProjectTypeID != "" && !uuidPattern.MatchString(query.ProjectTypeID) {
		return query, "Invalid UUID"
	}
	query.Category = strings.TrimSpace(values.Get("category"))
	if jsLength(query.Category) > 40 {
		return query, "Too big: expected string to have <=40 characters"
	}
	query.Q = strings.TrimSpace(values.Get("q"))
	if jsLength(query.Q) > 120 {
		return query, "Too big: expected string to have <=120 characters"
	}
	query.Locale = strings.TrimSpace(values.Get("locale"))
	if jsLength(query.Locale) > 15 {
		return query, "Too big: expected string to have <=15 characters"
	}

	if raw, ok := firstValue(values, "limit"); ok {
		limit, message := parseLimit(raw)
		if message != "" {
			return query, message
		}
		query.Limit = limit
	}
	if raw, ok := firstValue(values, "offset"); ok {
		offset, message := parseOffset(raw)
		if message != "" {
			return query, message
		}
		query.Offset = offset
	}
	if raw, ok := firstValue(values, "supports"); ok {
		parts := strings.Split(raw, ",")
		for _, part := range parts {
			item := strings.TrimSpace(part)
			if item == "" {
				continue
			}
			if item != "primitive" && item != "procedural" && item != "composite" {
				return query, `Invalid option: expected one of "primitive"|"procedural"|"composite"`
			}
			query.Supports = append(query.Supports, item)
		}
		if len(query.Supports) == 0 {
			return query, "Too small: expected array to have >=1 items"
		}
	}
	if message := rejectUnknownKeys(values, "projectTypeId", "category", "q", "locale", "limit", "offset", "supports"); message != "" {
		return query, message
	}
	return query, ""
}

func ParseSceneTemplateQuery(values url.Values) (SceneTemplateQuery, string) {
	query := SceneTemplateQuery{}
	query.ProjectTypeID = values.Get("projectTypeId")
	if query.ProjectTypeID != "" && !uuidPattern.MatchString(query.ProjectTypeID) {
		return query, "Invalid UUID"
	}
	query.Code = strings.TrimSpace(values.Get("code"))
	if jsLength(query.Code) > 40 {
		return query, "Too big: expected string to have <=40 characters"
	}
	query.Locale = strings.TrimSpace(values.Get("locale"))
	if jsLength(query.Locale) > 15 {
		return query, "Too big: expected string to have <=15 characters"
	}
	if message := rejectUnknownKeys(values, "projectTypeId", "code", "locale"); message != "" {
		return query, message
	}
	return query, ""
}

func rejectUnknownKeys(values url.Values, allowed ...string) string {
	set := make(map[string]struct{}, len(allowed))
	for _, key := range allowed {
		set[key] = struct{}{}
	}
	var unknown []string
	for key := range values {
		if _, ok := set[key]; !ok {
			unknown = append(unknown, key)
		}
	}
	if len(unknown) == 0 {
		return ""
	}
	sort.Strings(unknown)
	quoted := make([]string, len(unknown))
	for i, key := range unknown {
		quoted[i] = strconv.Quote(key)
	}
	if len(quoted) == 1 {
		return "Unrecognized key: " + quoted[0]
	}
	return "Unrecognized keys: " + strings.Join(quoted, ", ")
}

func firstValue(values url.Values, key string) (string, bool) {
	items, ok := values[key]
	if !ok || len(items) == 0 {
		return "", false
	}
	return items[0], true
}

func parseLimit(raw string) (int, string) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0, "Too small: expected number to be >=1"
	}
	value, err := strconv.ParseFloat(trimmed, 64)
	if err != nil || math.IsNaN(value) {
		return 0, "Invalid input: expected number, received NaN"
	}
	if math.IsInf(value, 0) || value > 200 {
		return 0, "Too big: expected number to be <=200"
	}
	if value < 1 {
		return 0, "Too small: expected number to be >=1"
	}
	if math.Trunc(value) != value {
		return 0, "Invalid input: expected int, received number"
	}
	return int(value), ""
}

func parseOffset(raw string) (int, string) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return 0, ""
	}
	value, err := strconv.ParseFloat(trimmed, 64)
	if err != nil || math.IsNaN(value) {
		return 0, "Invalid input: expected number, received NaN"
	}
	if math.IsInf(value, 0) || value < 0 {
		return 0, "Too small: expected number to be >=0"
	}
	if math.Trunc(value) != value {
		return 0, "Invalid input: expected int, received number"
	}
	return int(value), ""
}

func jsLength(value string) int {
	return len(utf16.Encode([]rune(value)))
}
