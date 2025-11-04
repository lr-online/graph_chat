"""v0_2_database_expansion

Revision ID: v0_2_expansion
Revises: 03251c562d5a
Create Date: 2025-11-04 05:09:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'v0_2_expansion'
down_revision: Union[str, Sequence[str], None] = '03251c562d5a'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema for v0.2 features."""
    # Add role field to users table
    op.add_column('users', sa.Column('role', sa.String(length=20), server_default='user', nullable=False))
    
    # Create admin_logs table for tracking admin operations
    op.create_table('admin_logs',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('admin_id', sa.Integer(), nullable=False),
        sa.Column('action', sa.Text(), nullable=False),
        sa.Column('target_user_id', sa.Integer(), nullable=True),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['admin_id'], ['users.id'], ),
        sa.ForeignKeyConstraint(['target_user_id'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    
    # Create attention_weights table for tracking node attention scores
    op.create_table('attention_weights',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('node_id', sa.Integer(), nullable=False),
        sa.Column('weight', sa.Float(), nullable=False, default=0.0),
        sa.Column('last_updated', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['node_id'], ['nodes.id'], ),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    
    # Create graph_compression_logs table for tracking compression operations
    op.create_table('graph_compression_logs',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('operation_type', sa.String(length=50), nullable=False),  # aggregation, archive, summarize
        sa.Column('target_node_ids', sa.JSON(), nullable=True),  # list of affected nodes
        sa.Column('result_summary', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ),
        sa.PrimaryKeyConstraint('id')
    )
    
    # Create indexes for performance
    op.create_index('ix_users_role', 'users', ['role'], unique=False)
    op.create_index('ix_admin_logs_admin_id', 'admin_logs', ['admin_id'], unique=False)
    op.create_index('ix_admin_logs_target_user_id', 'admin_logs', ['target_user_id'], unique=False)
    op.create_index('ix_admin_logs_created_at', 'admin_logs', ['created_at'], unique=False)
    
    op.create_index('ix_attention_weights_user_id', 'attention_weights', ['user_id'], unique=False)
    op.create_index('ix_attention_weights_node_id', 'attention_weights', ['node_id'], unique=False)
    op.create_index('ix_attention_weights_weight', 'attention_weights', ['weight'], unique=False)
    
    op.create_index('ix_graph_compression_logs_user_id', 'graph_compression_logs', ['user_id'], unique=False)
    op.create_index('ix_graph_compression_logs_operation_type', 'graph_compression_logs', ['operation_type'], unique=False)
    op.create_index('ix_graph_compression_logs_created_at', 'graph_compression_logs', ['created_at'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    # Drop indexes
    op.drop_index('ix_graph_compression_logs_created_at', table_name='graph_compression_logs')
    op.drop_index('ix_graph_compression_logs_operation_type', table_name='graph_compression_logs')
    op.drop_index('ix_graph_compression_logs_user_id', table_name='graph_compression_logs')
    
    op.drop_index('ix_attention_weights_weight', table_name='attention_weights')
    op.drop_index('ix_attention_weights_node_id', table_name='attention_weights')
    op.drop_index('ix_attention_weights_user_id', table_name='attention_weights')
    
    op.drop_index('ix_admin_logs_created_at', table_name='admin_logs')
    op.drop_index('ix_admin_logs_target_user_id', table_name='admin_logs')
    op.drop_index('ix_admin_logs_admin_id', table_name='admin_logs')
    
    op.drop_index('ix_users_role', table_name='users')
    
    # Drop tables
    op.drop_table('graph_compression_logs')
    op.drop_table('attention_weights')
    op.drop_table('admin_logs')
    
    # Drop column
    op.drop_column('users', 'role')