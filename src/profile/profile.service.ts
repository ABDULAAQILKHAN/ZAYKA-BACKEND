import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { createAdminClient } from '../lib/supabase-server';
import { handleSupabaseError } from '../lib/supabase-mappers';
import { toSnakeCase, toCamelCase } from '../common/utils/case-mapper';

@Injectable()
export class ProfileService {
  constructor(private readonly configService: ConfigService) {}

  private get client() {
    return createAdminClient(this.configService);
  }

  async findAll() {
    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false });

    handleSupabaseError(error, 'Failed to fetch profiles');
    return (data ?? []).map(row => toCamelCase(row));
  }

  async findOne(id: string) {
    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .eq('user_id', id)
      .maybeSingle();

    if (data) {
      const profile = toCamelCase(data);
      profile.totalCertificates = 0;
      profile.totalPublicCertificates = 0;
      return profile;
    }

    // Fallback for invited users (e.g., manager, staff, rider) without a profiles row
    const { data: authData, error: authError } = await this.client.auth.admin.getUserById(id);
    if (authError || !authData?.user) {
      throw new NotFoundException(`Profile with ID ${id} not found`);
    }

    const u = authData.user;
    return {
      userId: u.id,
      email: u.email ?? '',
      name: u.user_metadata?.full_name || u.user_metadata?.name || u.email || 'User',
      phone: u.user_metadata?.phone || u.phone || '',
      role: u.user_metadata?.role || u.app_metadata?.role || 'customer',
      isDark: u.user_metadata?.isDark ?? false,
      totalCertificates: 0,
      totalPublicCertificates: 0,
    };
  }

  async update(id: string, updateProfileDto: UpdateProfileDto) {
    const { id: _, sub: __, email: ___, ...updateData } = updateProfileDto as any;

    const payload = toSnakeCase(updateData);

    const { data, error } = await this.client
      .from('profiles')
      .update(payload)
      .eq('user_id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw new NotFoundException(`Profile with ID ${id} not found`);
    }

    return toCamelCase(data);
  }

  async updateTheme(id: string) {
    const profile = await this.findOne(id);

    const { data, error } = await this.client
      .from('profiles')
      .update({ is_dark: !profile.isDark })
      .eq('user_id', id)
      .select('*')
      .single();

    if (error || !data) {
      throw new NotFoundException(`Profile with ID ${id} not found`);
    }

    return toCamelCase(data);
  }

  async getTheme(id: string) {
    const profile = await this.findOne(id);
    return profile.isDark ?? false;
  }

  async remove(id: string) {
    const { error } = await this.client.from('profiles').delete().eq('user_id', id);
    handleSupabaseError(error, 'Failed to delete profile');
    return { message: `Profile with ID ${id} deleted successfully` };
  }
}
