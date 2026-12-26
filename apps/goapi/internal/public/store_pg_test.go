package public

import (
	"testing"

	"github.com/jackc/pgx/v5/pgtype"
)

func TestUUIDArrayArgumentEncoding(t *testing.T) {
	typeMap := pgtype.NewMap()
	ids := []string{"11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"}
	uuid, err := uuidParam(ids[0])
	if err != nil {
		t.Fatal(err)
	}
	if _, err := typeMap.Encode(pgtype.UUIDOID, pgtype.BinaryFormatCode, uuid, nil); err != nil {
		t.Fatalf("encode scalar UUID: %v", err)
	}
	uuids, err := uuidArrayParams(ids)
	if err != nil {
		t.Fatal(err)
	}
	for _, format := range []int16{pgtype.TextFormatCode, pgtype.BinaryFormatCode} {
		if _, err := typeMap.Encode(pgtype.UUIDArrayOID, format, uuids, nil); err != nil {
			t.Fatalf("encode UUID array format %d: %v", format, err)
		}
	}
	if _, err := uuidArrayParams([]string{"invalid"}); err == nil {
		t.Fatal("invalid UUID was accepted")
	}
}
