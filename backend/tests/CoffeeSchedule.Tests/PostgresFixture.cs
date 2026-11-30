using Npgsql;
using Testcontainers.PostgreSql;

namespace CoffeeSchedule.Tests;

[CollectionDefinition(nameof(PostgresFixture))]
public sealed class PostgresCollection : ICollectionFixture<PostgresFixture>;

public sealed class PostgresFixture : IAsyncLifetime
{
    private readonly PostgreSqlContainer _container = new PostgreSqlBuilder("postgres:17-alpine").Build();

    public Task InitializeAsync() => _container.StartAsync();

    public Task DisposeAsync() => _container.DisposeAsync().AsTask();

    public string NewDatabaseConnectionString() => new NpgsqlConnectionStringBuilder(_container.GetConnectionString())
    {
        Database = $"coffee_test_{Guid.NewGuid():N}",
        Pooling = false
    }.ConnectionString;
}
