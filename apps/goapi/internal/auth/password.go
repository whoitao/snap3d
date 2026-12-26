package auth

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"strings"

	"golang.org/x/crypto/scrypt"
)

// 与 packages/db/src/password.ts 完全一致的 Node scrypt 参数。
const (
	passwordScheme    = "scrypt"
	passwordSaltBytes = 16
	passwordKeyBytes  = 64
	scryptN           = 16384
	scryptR           = 8
	scryptP           = 1
)

var rawURL = base64.RawURLEncoding

// HashPassword 生成 scrypt$<salt>$<hash>（base64url），格式与 Node 实现兼容。
func HashPassword(password string) (string, error) {
	salt := make([]byte, passwordSaltBytes)
	if _, err := rand.Read(salt); err != nil {
		return "", err
	}
	key, err := scrypt.Key([]byte(password), salt, scryptN, scryptR, scryptP, passwordKeyBytes)
	if err != nil {
		return "", err
	}
	return passwordScheme + "$" + rawURL.EncodeToString(salt) + "$" + rawURL.EncodeToString(key), nil
}

// VerifyPassword 校验历史 Node 哈希；任何格式异常都按不匹配处理。
func VerifyPassword(password, stored string) bool {
	if stored == "" {
		return false
	}
	parts := strings.Split(stored, "$")
	if len(parts) != 3 || parts[0] != passwordScheme || parts[1] == "" || parts[2] == "" {
		return false
	}
	salt, err := rawURL.DecodeString(parts[1])
	if err != nil {
		return false
	}
	expected, err := rawURL.DecodeString(parts[2])
	if err != nil {
		return false
	}
	key, err := scrypt.Key([]byte(password), salt, scryptN, scryptR, scryptP, len(expected))
	if err != nil {
		return false
	}
	return subtle.ConstantTimeCompare(key, expected) == 1
}

var errPasswordPolicy = errors.New("password policy violation")

// ValidatePassword 对应 shared/auth.ts 的 passwordSchema。
func ValidatePassword(password string) string {
	if len([]rune(password)) < 8 {
		return "密码至少 8 个字符"
	}
	if len(password) > 200 {
		return "Too big: expected string to have <=200 characters"
	}
	hasLetter := false
	hasDigit := false
	for _, r := range password {
		switch {
		case r >= 'A' && r <= 'Z', r >= 'a' && r <= 'z':
			hasLetter = true
		case r >= '0' && r <= '9':
			hasDigit = true
		}
	}
	if !hasLetter {
		return "密码需包含字母"
	}
	if !hasDigit {
		return "密码需包含数字"
	}
	return ""
}
