using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CoffeeSchedule.Infrastructure.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddShiftSwaps : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            ReplaceOverlapConstraint(migrationBuilder, "DEFERRABLE INITIALLY IMMEDIATE");

            migrationBuilder.AddColumn<int>(
                name: "AssignmentVersion",
                table: "shifts",
                type: "integer",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.CreateTable(
                name: "shift_swaps",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uuid", nullable: false),
                    Status = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    CreatedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    PeerAcceptedAtUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    OfferedShiftId = table.Column<Guid>(type: "uuid", nullable: false),
                    RequesterId = table.Column<Guid>(type: "uuid", nullable: false),
                    OfferedStartUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    OfferedEndUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    OfferedVersion = table.Column<int>(type: "integer", nullable: false),
                    TargetShiftId = table.Column<Guid>(type: "uuid", nullable: false),
                    PeerId = table.Column<Guid>(type: "uuid", nullable: false),
                    TargetStartUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    TargetEndUtc = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    TargetVersion = table.Column<int>(type: "integer", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_shift_swaps", x => x.Id);
                    table.ForeignKey(
                        name: "FK_shift_swaps_employees_PeerId",
                        column: x => x.PeerId,
                        principalTable: "employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_shift_swaps_employees_RequesterId",
                        column: x => x.RequesterId,
                        principalTable: "employees",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_shift_swaps_shifts_OfferedShiftId",
                        column: x => x.OfferedShiftId,
                        principalTable: "shifts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_shift_swaps_shifts_TargetShiftId",
                        column: x => x.TargetShiftId,
                        principalTable: "shifts",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_shift_swaps_PeerId",
                table: "shift_swaps",
                column: "PeerId");

            migrationBuilder.CreateIndex(
                name: "IX_shift_swaps_RequesterId",
                table: "shift_swaps",
                column: "RequesterId");

            migrationBuilder.CreateIndex(
                name: "IX_shift_swaps_TargetShiftId",
                table: "shift_swaps",
                column: "TargetShiftId");

            migrationBuilder.CreateIndex(
                name: "ux_pending_swap_pair",
                table: "shift_swaps",
                columns: new[] { "OfferedShiftId", "TargetShiftId", "OfferedVersion", "TargetVersion" },
                unique: true,
                filter: "\"Status\" IN ('PendingPeer', 'PendingManager')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            ReplaceOverlapConstraint(migrationBuilder, "NOT DEFERRABLE");

            migrationBuilder.DropTable(
                name: "shift_swaps");

            migrationBuilder.DropColumn(
                name: "AssignmentVersion",
                table: "shifts");
        }

        private static void ReplaceOverlapConstraint(MigrationBuilder migrationBuilder, string timing)
        {
            migrationBuilder.Sql($"""
                ALTER TABLE shifts DROP CONSTRAINT ex_shifts_employee_overlap,
                    ADD CONSTRAINT ex_shifts_employee_overlap EXCLUDE USING gist (
                        "AssignedEmployeeId" WITH =,
                        tstzrange("StartsAtUtc", "EndsAtUtc", '[)') WITH &&
                    ) WHERE ("AssignedEmployeeId" IS NOT NULL AND "Status" <> 'Cancelled') {timing}
                """);
        }
    }
}
